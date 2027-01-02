/**
 * scripts/run-heavy.mjs and the helpers of tests/heavy/ (issue 14). The
 * heavy tests themselves run only in the manually started `Heavy checks`
 * workflow; these checks are fast and part of `npm test`.
 */

import { describe, it, expect } from 'test-anywhere';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { parse } from 'yaml';
import { summarizeJunit } from '../scripts/run-heavy.mjs';
import { heavyLimit, writeReport } from './heavy/helpers/report.js';
import { itUnless, noPosixShell, sandboxed } from './helpers/skip.js';

const scriptPath = fileURLToPath(
  new URL('../scripts/run-heavy.mjs', import.meta.url)
);

const PASSING_TEST = `import test from 'node:test';
import { mkdirSync, writeFileSync } from 'node:fs';
test('a passes', () => {
  mkdirSync(process.env.HEAVY_OUT, { recursive: true });
  writeFileSync(process.env.HEAVY_OUT + '/quality-a.md', '## Report of a, limit ' + process.env.HEAVY_LIMIT + '\\n');
});
`;
const FAILING_TEST = `import test from 'node:test';
import assert from 'node:assert';
test('b fails', () => {
  assert.equal(1, 2);
});
`;

function runHeavy(args, extraEnv = {}, node = 'node') {
  // A run inside GitHub Actions must not append to the real step summary;
  // blank values count as unset.
  const env = {
    ...process.env,
    GITHUB_STEP_SUMMARY: '',
    HEAVY_LIMIT: '',
    REQUIRE_GPU: '',
    REQUIRE_HEAVY_RESULTS: '',
    ...extraEnv,
  };
  const result = spawnSync(node, [scriptPath, ...args], {
    encoding: 'utf8',
    env,
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

const EXE = process.platform === 'win32' ? '.exe' : '';
const PATH_KEY =
  Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ??
  'PATH';
const pathDirs = (process.env[PATH_KEY] ?? '').split(path.delimiter);
const hasDeno = (dir) => dir !== '' && existsSync(path.join(dir, `deno${EXE}`));
// Node.js itself, by absolute path: the PATH given to the runner below has
// no Deno, and under Deno or Bun process.execPath is not Node.js.
const nodePath =
  process.versions.bun || globalThis.Deno
    ? pathDirs
        .map((dir) => path.join(dir, `node${EXE}`))
        .find((file) => file !== `node${EXE}` && existsSync(file))
    : process.execPath;
const noNodeWithoutDeno =
  !nodePath || hasDeno(path.dirname(nodePath))
    ? 'Node.js is not on PATH apart from Deno'
    : null;

/** The environment of a runner that finds no Deno on PATH. */
function withoutDeno(extraEnv = {}) {
  // Under the name process.env uses (Path on Windows): a second key that
  // differs only in case would make the value ambiguous.
  return {
    ...extraEnv,
    [PATH_KEY]: pathDirs.filter((dir) => !hasDeno(dir)).join(path.delimiter),
  };
}

function summaryRows(out) {
  return readFileSync(path.join(out, 'summary.md'), 'utf8')
    .split('\n')
    .filter((line) => /^\| \S+\.test\.js \|/.test(line));
}

function withTemporaryDir(callback) {
  const dir = mkdtempSync(path.join(tmpdir(), 'heavy-runner-'));
  try {
    return callback(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function withHeavyEnv(values, callback) {
  const saved = {};
  for (const [name, value] of Object.entries(values)) {
    saved[name] = process.env[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  try {
    return callback();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
}

describe('Deno GPU reports', () => {
  it('does not count ignored or missing Deno cases as executed tests', () => {
    const file = path.resolve('gpu-a.test.js');
    const report = (disabled, cases) =>
      summarizeJunit(
        [file],
        `<testsuite name="./gpu-a.test.js" tests="1" disabled="${disabled}" failures="0" errors="0">${cases}</testsuite>`
      )[0].result;
    expect(report(1, '<testcase><skipped/></testcase>')).toBe('no result');
    expect(report(0, '')).toBe('no result');
    expect(report(0, '<testcase><skipped/></testcase>')).toBe('no result');
    expect(report(-1, '<testcase/>')).toBe('no result');
    expect(report(0, '<testcase>')).toBe('no result');
    expect(report(0, '<testcase><failure/></testcase>')).toBe('fail');
    expect(report(0, '<testcase><error/></testcase>')).toBe('fail');
    expect(report(0, '<testcase time="0.01"/>')).toBe('pass');
    for (const test of [
      '<testcase/>',
      '<testcase time=""/>',
      '<testcase time="1e308"/>',
    ]) {
      expect(report(0, test)).toBe('no result');
    }
    const suite =
      '<testsuite name="./gpu-a.test.js" tests="1"><testcase time="0.1"/></testsuite>';
    expect(summarizeJunit([file], suite + suite)[0].result).toBe('no result');
    expect(
      summarizeJunit(
        [file],
        suite + suite.replace('tests="1"', 'tests="1" failures="1"')
      )[0].result
    ).toBe('fail');
    const partial = suite
      .replace('tests="1"', 'tests="2" disabled="1"')
      .replace(
        '</testsuite>',
        '<testcase time="0"><skipped/></testcase></testsuite>'
      );
    expect(summarizeJunit([file], partial)[0].result).toBe('no result');
    const contradictory = suite.replace(
      'tests="1"',
      'tests="1" disabled="0" skipped="1"'
    );
    expect(summarizeJunit([file], contradictory)[0].result).toBe('no result');
  });
});

describe('run-heavy.mjs', () => {
  itUnless(sandboxed)('rejects an unknown suite', () => {
    const result = runHeavy(['--suite', 'nope']);

    expect(result.status).toBe(2);
    expect(result.output).toContain('Unknown suite: nope');
    expect(result.output).toContain(
      'all, quality, recognition, roundtrip, copy, performance, gpu'
    );
  });

  itUnless(sandboxed)('rejects a limit that is not a positive integer', () => {
    expect(runHeavy(['--limit', '0']).status).toBe(2);
    expect(runHeavy(['--limit', 'many']).status).toBe(2);
  });

  itUnless(sandboxed)(
    'rejects unsafe limits and empty or incomplete CI selections',
    () => {
      withTemporaryDir((dir) => {
        const strict = { REQUIRE_HEAVY_RESULTS: '1' };
        const args = ['--suite', 'copy', '--dir', dir, '--out', dir];
        expect(runHeavy([...args, '--limit', '9007199254740992']).status).toBe(
          2
        );
        expect(runHeavy(args, strict).status).toBe(1);
        writeFileSync(path.join(dir, 'copy-a.test.js'), PASSING_TEST);
        expect(runHeavy(args, strict).status).toBe(0);
        expect(runHeavy(['--dir', dir, '--out', dir], strict).status).toBe(1);
      });
      expect(readWorkflow()).toContain("REQUIRE_HEAVY_RESULTS: '1'");
    }
  );

  itUnless(sandboxed)('reports an empty suite', () => {
    withTemporaryDir((dir) => {
      const result = runHeavy(['--suite', 'copy', '--dir', dir]);

      expect(result.status).toBe(0);
      expect(result.output).toContain('suite copy: no test files');
    });
  });

  itUnless(sandboxed)(
    'requires an executed test in each selected CI file',
    () => {
      withTemporaryDir((dir) => {
        const args = ['--suite', 'copy', '--dir', dir, '--out', dir];
        const strict = { REQUIRE_HEAVY_RESULTS: '1' };
        writeFileSync(path.join(dir, 'copy-empty.test.js'), '');
        writeFileSync(
          path.join(dir, 'copy-skipped.test.js'),
          `
        import { describe, test } from 'node:test';
        describe('group', () => {
          test.skip('missing');
          test.todo('later');
        });
      `
        );
        writeFileSync(path.join(dir, 'copy-real.test.js'), PASSING_TEST);
        writeFileSync(
          path.join(dir, 'copy-partial.test.js'),
          "import test from 'node:test'; test('measured', () => {});" +
            "\ntest.skip('unmeasured');"
        );
        const result = runHeavy(args, strict);
        expect(result.status).toBe(1);
        const rows = summaryRows(dir).join('\n');
        expect(rows).toContain('| copy-empty.test.js | no result |');
        expect(rows).toContain('| copy-skipped.test.js | no result |');
        expect(rows).toContain('| copy-partial.test.js | incomplete |');
        expect(rows).toContain('| copy-real.test.js | pass |');
      });
    }
  );

  itUnless(sandboxed)('runs only the chosen suite and writes a summary', () => {
    withTemporaryDir((root) => {
      const dir = path.join(root, 'heavy');
      mkdirSync(dir);
      writeFileSync(path.join(dir, 'quality-a.test.js'), PASSING_TEST);
      writeFileSync(path.join(dir, 'copy-b.test.js'), FAILING_TEST);

      const qualityOut = path.join(root, 'out-quality');
      mkdirSync(qualityOut);
      writeFileSync(path.join(qualityOut, 'previous.md'), 'stale measurement');
      const quality = runHeavy([
        '--suite',
        'quality',
        '--limit',
        '4',
        '--dir',
        dir,
        '--out',
        qualityOut,
      ]);

      expect(quality.status).toBe(0);
      const qualityRows = summaryRows(qualityOut);
      expect(qualityRows.length).toBe(1);
      expect(qualityRows[0]).toContain('| quality-a.test.js | pass |');
      const qualitySummary = readFileSync(
        path.join(qualityOut, 'summary.md'),
        'utf8'
      );
      expect(qualitySummary.includes('stale measurement')).toBe(false);
      expect(qualitySummary).toContain('## Report of a, limit 4');

      const allOut = path.join(root, 'out-all');
      const stepSummary = path.join(root, 'step-summary.md');
      writeFileSync(stepSummary, 'earlier step\n');
      const all = runHeavy(['--suite', 'all', '--dir', dir, '--out', allOut], {
        GITHUB_STEP_SUMMARY: stepSummary,
      });

      expect(all.status).toBe(1);
      const allRows = summaryRows(allOut);
      expect(allRows.length).toBe(2);
      expect(allRows[0]).toContain('| copy-b.test.js | fail |');
      expect(allRows[1]).toContain('| quality-a.test.js | pass |');
      expect(readFileSync(path.join(allOut, 'summary.md'), 'utf8')).toContain(
        '## Report of a, limit undefined'
      );
      const stepSummaryText = readFileSync(stepSummary, 'utf8');
      expect(stepSummaryText.startsWith('earlier step\n')).toBe(true);
      expect(stepSummaryText).toContain('| copy-b.test.js | fail |');
      expect(stepSummaryText).toContain('## Report of a, limit undefined');
    });
  });
});

describe('run-heavy.mjs and the gpu suite', () => {
  itUnless(sandboxed, noNodeWithoutDeno)(
    'skips the GPU files without Deno unless REQUIRE_GPU=1',
    () => {
      withTemporaryDir((root) => {
        const dir = path.join(root, 'heavy');
        mkdirSync(dir);
        writeFileSync(path.join(dir, 'gpu-a.test.js'), FAILING_TEST);
        writeFileSync(path.join(dir, 'quality-a.test.js'), PASSING_TEST);

        const out = path.join(root, 'out');
        const args = ['--dir', dir, '--out', out];
        const skipped = runHeavy(args, withoutDeno(), nodePath);

        expect(skipped.status).toBe(0);
        const rows = summaryRows(out);
        expect(rows.length).toBe(2);
        expect(rows.find((row) => row.includes('gpu-a.test.js'))).toContain(
          '| gpu-a.test.js | skipped (no Deno) |'
        );
        expect(rows.find((row) => row.includes('quality-a.test.js'))).toContain(
          '| quality-a.test.js | pass |'
        );

        const strict = runHeavy(
          [...args, '--suite', 'gpu'],
          withoutDeno({ REQUIRE_HEAVY_RESULTS: '1' }),
          nodePath
        );
        expect(strict.status).toBe(1);

        const required = runHeavy(
          args,
          withoutDeno({ REQUIRE_GPU: '1' }),
          nodePath
        );
        expect(required.status).toBe(1);
        expect(required.output).toContain('suite gpu needs Deno on PATH');
      });
    }
  );
});

describe('heavy test helpers', () => {
  it('heavyLimit falls back', () => {
    withHeavyEnv({ HEAVY_LIMIT: undefined }, () => {
      expect(heavyLimit(7)).toBe(7);
    });
    withHeavyEnv({ HEAVY_LIMIT: '3' }, () => {
      expect(heavyLimit(7)).toBe(3);
    });
    for (const value of ['', '0', '-2', '1.5', 'many']) {
      withHeavyEnv({ HEAVY_LIMIT: value }, () => {
        expect(heavyLimit(7)).toBe(7);
      });
    }
  });

  itUnless(sandboxed)('writeReport writes Markdown and JSON', () => {
    withTemporaryDir((dir) => {
      const out = path.join(dir, 'reports');
      withHeavyEnv({ HEAVY_OUT: out }, () => {
        writeReport('demo', '## Demo', { value: 1 });
      });

      expect(readFileSync(path.join(out, 'demo.md'), 'utf8')).toBe('## Demo\n');
      expect(
        JSON.parse(readFileSync(path.join(out, 'demo.json'), 'utf8'))
      ).toEqual({ value: 1 });
    });
  });
});

// Windows checkouts may have CRLF line endings.
function readWorkflow() {
  return readFileSync('.github/workflows/heavy.yml', 'utf8').replace(
    /\r\n/g,
    '\n'
  );
}

describe('heavy test isolation', () => {
  itUnless(sandboxed, noPosixShell)(
    'uploads only reports from this dispatch',
    () => {
      const { run } = parse(readWorkflow()).jobs.heavy.steps.find(
        (step) => step.name === 'Record inputs and validate the item limit'
      );
      withTemporaryDir((dir) => {
        const out = path.join(dir, 'reports', 'heavy');
        mkdirSync(out, { recursive: true });
        writeFileSync(path.join(out, 'recognition-decode.md'), 'from checkout');
        const result = spawnSync(
          'bash',
          ['-ec', `git() { echo fixture; }\n${run}`],
          {
            cwd: dir,
            env: { ...process.env, RUNNER_TEMP: dir, SUITE: 'copy', LIMIT: '' },
          }
        );
        expect(result.status).toBe(0);
        expect(existsSync(path.join(out, 'recognition-decode.md'))).toBe(false);
        expect(readFileSync(path.join(out, 'inputs.txt'), 'utf8')).toContain(
          'revision=fixture\nsuite=copy'
        );
      });
    }
  );
  it('adds evaluation to the selected suite and requires the copy engine built in CI', () => {
    const step = parse(readWorkflow()).jobs.heavy.steps.find(
      ({ name }) => name === 'Run heavy checks'
    );
    expect(step.if.includes('inputs.evaluation')).toBe(false);
    expect(step.env.REQUIRE_WASM).toContain("inputs.suite == 'copy'");
  });
  it('keeps heavy tests out of the regular runs', () => {
    expect(readFileSync('bunfig.toml', 'utf8')).toContain('tests/heavy/**');
    const deno = JSON.parse(readFileSync('deno.json', 'utf8'));
    expect(deno.test.exclude).toContain('tests/heavy/');
    expect(
      JSON.parse(readFileSync('package.json', 'utf8')).scripts.test
    ).toContain('tests/*.test.js');
    expect(existsSync('tests/heavy/README.md')).toBe(true);
  });

  it('starts the heavy workflow only by hand', () => {
    const workflow = readWorkflow();
    const triggers = workflow.slice(
      workflow.indexOf('\non:\n'),
      workflow.indexOf('\npermissions:\n')
    );

    expect(workflow).toContain('name: Heavy checks');
    expect(triggers).toContain('workflow_dispatch:');
    expect(triggers).not.toMatch(/^\s{2}(push|pull_request|schedule):/m);
    expect(workflow).toContain('npm run test:heavy -- --suite "$SUITE"');
  });

  it('runs timing comparisons on the selected CPU without cancelling the other class', () => {
    const workflow = parse(readWorkflow());
    const input = workflow.on.workflow_dispatch.inputs['performance-runner'];
    expect(input.default).toBe('ubuntu-24.04');
    expect(input.options).toEqual(['ubuntu-24.04', 'ubuntu-24.04-arm']);
    expect(workflow.jobs.heavy['runs-on']).toContain(
      "inputs.suite == 'performance' && inputs.performance-runner"
    );
    const groups = Object.values(workflow.jobs).map(
      (job) => job.concurrency.group
    );
    expect(
      groups.every((group) => group.includes('inputs.performance-runner'))
    ).toBe(true);
  });

  it('gives suite gpu a software adapter and requires it', () => {
    const workflow = readWorkflow();
    const runStep = workflow.indexOf('- name: Run heavy checks');
    for (const step of [
      'Install the software OpenGL ES driver',
      'Setup Deno',
      'Show the WebGPU adapter',
    ]) {
      const index = workflow.indexOf(`- name: ${step}`);
      expect(index > 0 && index < runStep).toBe(true);
    }
    for (const name of [
      'libegl1',
      'libgles2',
      'libegl-mesa0',
      'libgl1-mesa-dri',
    ]) {
      expect(workflow).toContain(name);
    }
    expect(workflow).toContain('deno run -A scripts/gpu-adapter.mjs');
    expect(workflow.slice(runStep)).toContain(
      "REQUIRE_GPU: ${{ (inputs.suite == 'gpu' || inputs.suite == 'all') && '1' || '' }}"
    );
  });

  it('runs regular runtime tests on Ubuntu with an optional GPU', () => {
    const release = parse(
      readFileSync('.github/workflows/release.yml', 'utf8')
    );
    const runtimeTests = release.jobs.test;

    expect(runtimeTests.strategy.matrix).toEqual({
      runtime: ['node', 'node-fitting', 'bun', 'deno'],
      os: ['ubuntu-24.04'],
    });
    expect(runtimeTests.env?.REQUIRE_GPU).toBe(undefined);
    for (const step of runtimeTests.steps) {
      expect(step.env?.REQUIRE_GPU).toBe(undefined);
    }
  });

  // The step budget owns the deadline (docs/CI-TIMEOUT-BUDGETS.md): it must
  // expire with room for checkout, install and upload before the job cap.
  it('lets the heavy step budget expire before the job backstop', () => {
    const workflow = readWorkflow();
    const budgets = Array.from(
      workflow.matchAll(/run-with-budget-warning\.sh (\d+) "Heavy checks"/g),
      (match) => Number(match[1])
    );
    const heavyJob = workflow.slice(
      workflow.indexOf('\n  heavy:\n'),
      workflow.indexOf('\n  pipeline-status:\n')
    );
    const backstop = Number(heavyJob.match(/timeout-minutes: (\d+)/)[1]);

    expect(budgets).toEqual([5400, 18000]);
    expect(workflow).toContain('5400 "Heavy checks" taskset -c "$core"');
    expect(backstop).toBeLessThanOrEqual(360);
    expect(backstop * 60 - Math.max(...budgets)).toBeGreaterThanOrEqual(
      20 * 60
    );
  });
});

describe('copy suite evidence', () => {
  it('requires each recording and tier exactly once and checks every threshold', async () => {
    const { copyFailures } = await import('./heavy/helpers/copy-gates.js');
    const row = {
      id: 'en',
      tier: 'medium',
      f0: { rmseCents: 100, vde: 0.1 },
      timingError: 20,
      mcd: 70,
    };
    const other = { ...row, tier: 'studio' };
    const limits = {
      f0RmseCents: 100,
      voicingError: 0.1,
      timingErrorMs: 20,
      mcdDb: 70,
    };
    const check = (rows, thresholds = limits) =>
      copyFailures(rows, [row], ['medium', 'studio'], thresholds);
    expect(check([row, other])).toEqual([]);
    expect(() => check([row])).toThrow(/Missing/);
    expect(() => check([row, row])).toThrow(/duplicate/);
    for (const key of Object.keys(limits)) {
      expect(() =>
        check([row, other], { ...limits, [key]: undefined })
      ).toThrow(/threshold/);
    }
    expect(
      check([row, { ...other, f0: null, timingError: NaN, mcd: 71 }])
    ).toEqual([{ id: 'en', tier: 'studio', missed: Object.keys(limits) }]);
  });
  it('requires measurable, monotonic progress from a positive distance', async () => {
    const { improvedDistance } = await import('./heavy/helpers/copy-gates.js');
    expect(improvedDistance([0, 0])).toBe(false);
    expect(improvedDistance([1, 1.2, 0.8])).toBe(false);
    expect(improvedDistance([1, 0.91])).toBe(false);
    expect(improvedDistance([1, 0.9])).toBe(true);
  });
  it('rejects invalid measurements even when other rows meet the median', async () => {
    const { voiceFitGates } =
      await import('./heavy/helpers/voice-fit-report.js');
    const errors = {
      vocalTractLength: 0,
      pitch: 0,
      speechRate: 0,
      tenseness: 0,
      breathiness: 0,
    };
    const row = {
      transcript: true,
      covered: true,
      truth: { vocalTractLength: 16 },
      parameters: { vocalTractLength: { value: 16, sd: 0.1 } },
      errors,
    };
    for (const invalid of [NaN, Infinity, null]) {
      const gates = voiceFitGates({
        synthetic: [
          row,
          row,
          { ...row, errors: { ...errors, pitch: invalid } },
        ],
        golden: [
          { id: 'a', transcript: true, distance: 1, presetDistance: invalid },
        ],
      });
      expect(
        gates.filter(({ passed }) => !passed).map(({ metric }) => metric)
      ).toEqual(['median pitch error', 'a distance']);
    }
  });
  it('requires valid uncertainty readings even when 80% of heads are covered', async () => {
    const { tractCoverage, voiceFitGates } =
      await import('./heavy/helpers/voice-fit-report.js');
    const row = (value, sd, covered) => ({
      transcript: false,
      truth: { vocalTractLength: 16 },
      parameters: { vocalTractLength: { value, sd } },
      errors: {},
      covered,
    });
    const passes = (last) =>
      voiceFitGates({
        synthetic: [...Array(4).fill(row(16, 0.1, true)), last],
        golden: [],
      }).find(({ metric }) => metric === 'tract 3 SD coverage').passed;
    expect(tractCoverage({ value: 17.5, sd: 0.5 }, 16)).toBe(true);
    expect(passes(row(17, 0.1, false))).toBe(true);
    expect(passes(row(17, 0.1, true))).toBe(false);
    expect(passes(row(17, Number.MAX_VALUE, true))).toBe(false);
    for (const invalid of [NaN, Infinity, -1, null, undefined, '1']) {
      expect(tractCoverage({ value: 17, sd: invalid }, 16)).toBe(null);
      expect(tractCoverage({ value: 17, sd: 0.1 }, invalid)).toBe(null);
      expect(passes(row(17, invalid, true))).toBe(false);
      expect(passes(row(invalid, 0.1, false))).toBe(false);
    }
  });
  it('rejects incomplete, invalid and late CPU measurements', async () => {
    const { assertCopyResults } = await import('../scripts/check-app-copy.mjs');
    const normal = {
      rate: 1,
      stable: true,
      elapsed: 20000,
      longest: 100,
      requests: [],
    };
    const slow = { ...normal, rate: 6 };
    assertCopyResults([normal, slow]);
    expect(() => assertCopyResults([normal])).toThrow();
    for (const patch of [
      { elapsed: NaN },
      { elapsed: -1 },
      { longest: NaN },
      { longest: -1 },
      { elapsed: 20001 },
      { stable: false },
      { longest: 101 },
      { requests: ['unexpected'] },
    ]) {
      expect(() =>
        assertCopyResults([normal, { ...slow, ...patch }])
      ).toThrow();
    }
  });
  it('requires Chromium for manual copy checks and defaults tracing off', () => {
    const workflow = parse(readFileSync('.github/workflows/heavy.yml', 'utf8'));
    const step = workflow.jobs.heavy.steps.find(
      ({ name }) => name === 'Run heavy checks'
    );
    expect(step.env.REQUIRE_COPY_BROWSER).toContain(
      "inputs.suite == 'copy' || inputs.suite == 'all'"
    );
    expect(
      workflow.on.workflow_dispatch.inputs['copy-diagnostics'].default
    ).toBe(false);
    expect(step.env.COPY_DIAGNOSTICS).toContain('inputs.copy-diagnostics');
  });
});

itUnless(sandboxed)(
  'requires a real passing measurement from a filtered Node run',
  () => {
    withTemporaryDir((dir) => {
      const file = path.join(dir, 'measurement.test.mjs');
      writeFileSync(
        file,
        `import test from 'node:test';
test('measured', () => {});
test.skip('skipped');
test.todo('future');
test('failed', () => { throw new Error('missed limit'); });
`
      );
      const measure = (name) =>
        spawnSync('node', ['scripts/run-required-test.mjs', name, file], {
          env: { ...process.env, NODE_TEST_CONTEXT: '' },
        }).status;
      expect(measure('measured')).toBe(0);
      for (const name of ['renamed', 'skipped', 'future', 'failed']) {
        expect(measure(name)).toBe(1);
      }
    });
  }
);
