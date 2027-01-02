/** Bounded scheduling fixtures: full coverage, ordering and failure propagation. */
import { describe, expect } from 'test-anywhere';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  HANG_GUARD_MS,
  removeFixture,
  runBounded,
} from './helpers/bounded-run.js';
import { itUnless, noPosixShell, sandboxed } from './helpers/skip.js';

// Bun finishes matching before workers drain the queue of modes and
// eight --shard chunks of the ordinary files, each run exactly once. Modes
// and chunk one wait for each other, so the workers must run concurrently.
// Deno and Node split matching by test name and start both halves with the
// bulk run. Node also starts a fitting lane and runs the device benchmark last.
const fixture = `#!/usr/bin/env bash
set -eu
runtime="$1"
root="$2"
failure="$3"
shift 3
role=bulk
lane=
for argument in "$@"; do
  case "$argument" in
    tests/voice-match.test.js) role=matching ;;
    tests/voice-fit.test.js) if [ "$runtime" = node ]; then role=fitting; fi ;;
    tests/device-benchmark.test.js) if [ "$runtime" = node ]; then role=benchmark; fi ;;
    tests/recognition-modes.test.js) if [ "$runtime" = bun ]; then role=modes; fi ;;
    --test-name-pattern='^(?!.*matches a)'|--test-skip-pattern=*|--filter='/^([^m]|$)/') lane=rest ;;
    --shard=*/8) role="chunk\${argument#--shard=}"; role="\${role%/8}" ;;
  esac
done
role=\${lane:-$role}
if [ -f "$root/$role.started" ]; then exit 97; fi
if [ "$role" = benchmark ]; then
  for other in matching rest fitting bulk; do
    [ -f "$root/$other.finished" ] || exit 95
  done
fi
printf '%s\\n' "$@" > "$root/$role.args"
touch "$root/$role.started"
for ((poll=0; poll<500; poll++)); do
  ready=false
  if [ "$runtime" = bun ]; then
    if [ "$role" = matching ] || [ "$role" = rest ]; then
      if [ "\${BUN_QUEUE_WORKERS:-2}" = 3 ]; then
        if [ ! -f "$root/rest.started" ] || [ ! -f "$root/matching.started" ]; then
          sleep 0.01
          continue
        fi
      fi
      ! ls "$root"/chunk*.started "$root"/modes.started >/dev/null 2>&1 || exit 98
      ready=true
    elif [ ! -f "$root/matching.finished" ]; then
      exit 96
    elif [ "\${BUN_QUEUE_WORKERS:-2}" = 3 ] && [ ! -f "$root/rest.finished" ]; then
      exit 94
    elif [ "\${BUN_QUEUE_WORKERS:-2}" = 3 ] && [ ! -f "$root/chunk2.started" ]; then
      ready=false
    elif [ "$role" = modes ]; then
      [ -f "$root/chunk1.started" ] && ready=true
    elif [ "$role" = chunk1 ]; then
      [ -f "$root/modes.started" ] && ready=true
    else
      ready=true
    fi
  elif [ -f "$root/matching.started" ] && [ -f "$root/bulk.started" ] &&
    [ -f "$root/rest.started" ] &&
    { [ "$runtime" != node ] || [ -f "$root/fitting.started" ]; }; then
    ready=true
  fi
  if [ "$ready" = true ]; then
    touch "$root/$role.finished"
    if [ "$failure" = "$role" ]; then exit 7; fi
    exit 0
  fi
  sleep 0.01
done
exit 99
`;

// Flags each process receives after the runtime's own test flags.
const CHUNKS = Array.from({ length: 8 }, (_, i) => `chunk${i + 1}`);
const SCHEDULING = Object.fromEntries(
  CHUNKS.map((role, i) => [role, [`--shard=${i + 1}/8`]])
);
const BUN_MATCHING = {
  matching: ['--test-name-pattern=matches a'],
  rest: ['--test-name-pattern=^(?!.*matches a)'],
};
const NODE_SCHEDULING = {
  matching: ['--test-name-pattern=matches a'],
  rest: ['--test-skip-pattern=matches a'],
  fitting: ['--test-concurrency=1'],
};
const DENO_SCHEDULING = {
  matching: ['--filter=/^m/'],
  rest: ['--filter=/^([^m]|$)/'],
};
const RUNTIME_SCHEDULING = { node: NODE_SCHEDULING, deno: DENO_SCHEDULING };
const schedulingFlags = (runtime, role) =>
  SCHEDULING[role] ?? RUNTIME_SCHEDULING[runtime]?.[role] ?? [];

// Files of every process but the bulk one, which runs the remaining files.
const ROLE_FILES = {
  matching: ['tests/voice-match.test.js'],
  rest: ['tests/voice-match.test.js'],
  fitting: ['tests/recognition-modes.test.js', 'tests/voice-fit.test.js'],
  benchmark: ['tests/device-benchmark.test.js'],
  modes: ['tests/recognition-modes.test.js'],
};
const roleFiles = (role) => ROLE_FILES[role];

describe('Runtime suite scheduling', () => {
  for (const runtime of ['node', 'deno', 'bun']) {
    const roles =
      runtime === 'bun'
        ? ['matching', 'modes', ...CHUNKS]
        : runtime === 'node'
          ? ['matching', 'rest', 'fitting', 'bulk', 'benchmark']
          : ['matching', 'rest', 'bulk'];
    const flags =
      runtime === 'node'
        ? ['--test', '--test-timeout=30000']
        : runtime === 'deno'
          ? ['test', '-A', '--parallel']
          : ['test', '--timeout', '30000'];
    for (const failing of [
      'none',
      ...roles,
      ...(runtime === 'bun' ? ['rest'] : []),
    ]) {
      const ubuntu =
        runtime === 'bun' && ['matching', 'rest', 'chunk2'].includes(failing);
      itUnless(sandboxed, noPosixShell)(
        `${runtime}: retains every file and reaps all phases (${failing} fails)`,
        async () => {
          const root = mkdtempSync(path.join(tmpdir(), 'runtime-shards-'));
          let failure;
          try {
            const command = path.join(root, 'fixture.sh');
            writeFileSync(command, fixture);
            const launcher =
              runtime === 'bun'
                ? ['scripts/run-bun-tests.sh']
                : ['scripts/run-runtime-tests.sh', runtime];
            let result = 0,
              stderr = '';
            try {
              await runBounded(
                'bash',
                [...launcher, 'bash', command, runtime, root, failing],
                {
                  timeout: HANG_GUARD_MS,
                  env: {
                    ...process.env,
                    BUN_QUEUE_WORKERS: ubuntu ? '3' : '2',
                  },
                }
              );
            } catch (error) {
              if (error.timedOut || !Number.isInteger(error.code)) {
                throw error;
              }
              stderr = error.stderr;
              result = error.code;
            }
            expect(result).toBe(failing === 'none' ? 0 : 7, stderr);
            const remaining = readdirSync('tests')
              .filter(
                (file) =>
                  file.endsWith('.test.js') &&
                  file !== 'voice-match.test.js' &&
                  !(
                    runtime === 'node' &&
                    ['device-benchmark.test.js', 'voice-fit.test.js'].includes(
                      file
                    )
                  ) &&
                  !(runtime !== 'deno' && file === 'recognition-modes.test.js')
              )
              .map((file) => `tests/${file}`)
              .sort();
            for (const role of ubuntu ? [...roles, 'rest'] : roles) {
              const args = readFileSync(path.join(root, `${role}.args`), 'utf8')
                .trim()
                .split('\n');
              const scheduling =
                (ubuntu && BUN_MATCHING[role]) ||
                schedulingFlags(runtime, role);
              expect(args.splice(0, flags.length + scheduling.length)).toEqual([
                ...flags,
                ...scheduling,
              ]);
              expect(args.sort()).toEqual(roleFiles(role) ?? remaining);
              expect(
                readFileSync(path.join(root, `${role}.finished`), 'utf8')
              ).toBe('');
            }
          } catch (error) {
            failure = error;
            throw error;
          } finally {
            removeFixture(root, failure);
          }
        }
      );
    }
  }
});

describe('Native Deno scheduling', () => {
  const nativeDeno = globalThis.Deno?.version?.deno;
  const bash =
    !sandboxed && nativeDeno && process.platform === 'win32'
      ? path.join(
          process.env.ProgramFiles ?? 'C:/Program Files',
          'Git',
          'bin',
          'bash.exe'
        )
      : 'bash';
  itUnless(
    sandboxed,
    !nativeDeno && 'requires native Deno',
    bash !== 'bash' && !existsSync(bash) && 'requires Git Bash'
  )(
    'Deno: native executable runs both voice-matching groups exactly once',
    async () => {
      const root = mkdtempSync(path.join(tmpdir(), 'deno-shards-'));
      let failure;
      try {
        const tests = path.join(root, 'tests');
        mkdirSync(tests);
        const createMarker = (name) =>
          `Deno.test('${name}', () => Deno.writeTextFileSync('${name}.ran', '', { createNew: true }));`;
        writeFileSync(
          path.join(tests, 'voice-match.test.js'),
          [createMarker('matching'), createMarker('remaining')].join('\n')
        );
        writeFileSync(
          path.join(tests, 'other.test.js'),
          createMarker('ordinary')
        );
        const runner = path
          .resolve('scripts/run-runtime-tests.sh')
          .replaceAll('\\', '/');
        await runBounded(
          bash,
          [runner, 'deno', process.execPath.replaceAll('\\', '/')],
          { cwd: root, timeout: HANG_GUARD_MS }
        );
        expect(
          readdirSync(root)
            .filter((name) => name.endsWith('.ran'))
            .sort()
        ).toEqual(['matching.ran', 'ordinary.ran', 'remaining.ran']);
      } catch (error) {
        failure = error;
        throw error;
      } finally {
        removeFixture(root, failure);
      }
    }
  );
});

itUnless(
  sandboxed,
  noPosixShell,
  !globalThis.Bun && 'requires native Bun'
)(
  'Bun: native filters cover all groups once without repeating any case',
  async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'bun-shards-'));
    let failure;
    try {
      const tests = path.join(root, 'tests');
      mkdirSync(tests);
      const marker = (name) =>
        `test('${name}', () => writeFileSync('${name}.ran', '', { flag: 'wx' }));`;
      const write = (file, source) =>
        writeFileSync(
          path.join(tests, `${file}.test.js`),
          `import {test,describe} from 'bun:test'; import {writeFileSync} from 'node:fs';\n${source}`
        );
      write(
        'voice-match',
        `describe('matchVoice',()=>{${marker('matches a voice')}${marker('another voice')}});`
      );
      write('recognition-modes', marker('modes'));
      for (const file of CHUNKS) {
        write(file, marker(file));
      }
      await runBounded(
        'bash',
        [path.resolve('scripts/run-runtime-tests.sh'), 'bun', process.execPath],
        {
          cwd: root,
          timeout: HANG_GUARD_MS,
          env: { ...process.env, BUN_QUEUE_WORKERS: '3' },
        }
      );
      expect(
        readdirSync(root)
          .filter((name) => name.endsWith('.ran'))
          .sort()
      ).toEqual(
        ['another voice', 'matches a voice', 'modes', ...CHUNKS]
          .map((name) => `${name}.ran`)
          .sort()
      );
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      removeFixture(root, failure);
    }
  }
);

itUnless(sandboxed, noPosixShell)(
  'partitions the Node matrix without losing failures or duplicating files',
  async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'node-matrix-'));
    try {
      const record = path.join(root, 'record.sh');
      writeFileSync(
        record,
        `#!/usr/bin/env bash
group=$1
shift
printf '%s\\n' "$@" > "$group-$$"
exit 7
`
      );
      const collect = async (group) => {
        let status = 0;
        try {
          await runBounded(
            'bash',
            [
              'scripts/run-runtime-tests.sh',
              'node',
              `--${group}`,
              'bash',
              record,
              path.join(root, group),
            ],
            { timeout: HANG_GUARD_MS }
          );
        } catch (error) {
          status = error.code;
        }
        expect(status).toBe(7);
        return readdirSync(root)
          .filter((name) => name.startsWith(`${group}-`))
          .flatMap((name) =>
            readFileSync(path.join(root, name), 'utf8').trim().split('\n')
          );
      };
      const bulk = await collect('bulk');
      const fitting = await collect('fitting');
      expect(fitting).toContain('--test-name-pattern=matches a');
      expect(fitting).toContain('--test-skip-pattern=matches a');
      const files = (args) =>
        args.filter((arg) => arg.startsWith('tests/')).sort();
      expect(files(fitting)).toEqual([
        'tests/recognition-modes.test.js',
        'tests/voice-fit.test.js',
        'tests/voice-match.test.js',
        'tests/voice-match.test.js',
      ]);
      const expected = readdirSync('tests')
        .filter((name) => name.endsWith('.test.js'))
        .map((name) => `tests/${name}`)
        .sort();
      expect(files(bulk)).toEqual(
        expected.filter((file) => !fitting.includes(file))
      );
    } finally {
      removeFixture(root);
    }
  }
);
