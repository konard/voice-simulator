/**
 * Lowest settings (issue 81): 8 kHz synthesis and recognition, one row of
 * the certification matrix and the publication rules of
 * scripts/lowest-settings.mjs. The full matrix is a heavy suite
 * (tests/heavy/lowest-settings.test.js). Unlicense.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { promisify } from 'node:util';
import { recognize, synthesize } from '../src/index.js';
import { peakRssMb } from '../scripts/lowest-settings.mjs';
import {
  passes,
  README_END,
  README_START,
  REPORT_PATH,
  ROW_HEAP_FLAGS,
  judge,
  replaceReadmeTable,
} from '../scripts/lowest-report.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SCRIPT = path.join(ROOT, 'scripts/lowest-settings.mjs');
const run = promisify(execFile);
const text = 'Hello world.';
let spoken;
const speak = () =>
  (spoken ??= synthesize(text, { lang: 'en', tier: 'telephone', seed: 1 }));

// The matrix measures a Node subprocess even when Bun or Deno hosts
// the test. The speech and recognition tests below use the host runtime.
const oneRow = run(
  'node',
  [
    ...ROW_HEAP_FLAGS,
    SCRIPT,
    '--row',
    'synthesis',
    '--engine',
    'js',
    '--limit',
    '1',
  ],
  { cwd: ROOT, env: { ...process.env, UV_THREADPOOL_SIZE: '1' } }
);
oneRow.catch(() => {});

it('measures the row address space even when a large test runner launched it', () => {
  const status = 'VmHWM:\t  229376 kB\nVmRSS:\t  131072 kB\n';
  assert.equal(
    peakRssMb(
      () => status,
      () => 908256
    ),
    224
  );
  assert.equal(
    peakRssMb(
      () => 'VmRSS: 512 kB',
      () => 262144
    ),
    256
  );
  assert.equal(
    peakRssMb(
      () => {
        throw new Error('no procfs');
      },
      () => 131072
    ),
    128
  );
});

it('certifies memory only when both engines complete at or below the limit', () => {
  const conditions = { pinned: true, limit: null, node: 'v24.22.3' };
  const check = (js, rust, environment = conditions) =>
    judge(
      { synthesis: { js, rust } },
      {
        synthesis: { memory: { peakRssMb: 256 } },
      },
      {},
      environment
    ).synthesis.memory.status;
  const fits = { peakRssMb: 256, capped: { heapLimitMb: 192 } };
  assert.equal(check(fits, fits), 'certified');
  assert.equal(
    check(fits, fits, { ...conditions, node: 'v26.0.0' }),
    'unavailable'
  );
  assert.equal(check(fits, { ...fits, peakRssMb: 0 }), 'unavailable');
  assert.equal(check(fits, undefined), 'unavailable');
  assert.equal(check(fits, { peakRssMb: 256 }), 'unavailable');
  assert.equal(check(fits, fits, { ...conditions, limit: 1 }), 'unavailable');
  assert.equal(
    check(fits, fits, { ...conditions, pinned: false }),
    'unavailable'
  );
  assert.equal(
    check(fits, fits, {
      ...conditions,
      rowMeasurements: { synthesis: { ...conditions, limit: 1 } },
    }),
    'unavailable'
  );
  assert.equal(
    check(fits, fits, {
      ...conditions,
      node: 'v26.0.0',
      rowMeasurements: { synthesis: conditions },
    }),
    'certified'
  );
  assert.equal(check(fits, { engine: 'rust', error: 'failed' }), 'failed');
  assert.equal(check(fits, { peakRssMb: 256.001 }), 'failed');
  assert.equal(
    check(fits, {
      ...fits,
      engine: 'rust',
      capped: { crashed: 'out of memory' },
    }),
    'failed'
  );
});

describe('lowest settings', () => {
  it('speaks at 8 kHz', () => {
    const { samples, sampleRate } = speak();
    assert.equal(sampleRate, 8000);
    assert.ok(samples.length > 0.3 * sampleRate);
    let peak = 0;
    for (const sample of samples) {
      assert.ok(Number.isFinite(sample));
      peak = Math.max(peak, Math.abs(sample));
    }
    assert.ok(peak >= 0.01 && peak <= 1, `peak ${peak}`);
  });

  it('understands its own 8 kHz speech', () => {
    const { samples, sampleRate } = speak();
    // One language: without it every lexicon is built (about 4x the CPU).
    const heard = recognize(samples, sampleRate, {
      languages: ['en'],
      level: 'low',
    });
    const said = heard.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .trim();
    // The books behind the counts never saw "hello"; without the
    // spoken-language counts that the decoder backs off to, it is heard as
    // "Her no world." (issue 181).
    assert.equal(said, 'hello world', heard.text);
  });

  it('runs one row', { timeout: 120_000 }, async () => {
    const { stdout } = await oneRow;
    const result = JSON.parse(stdout.trim().split('\n').at(-1));
    assert.equal(result.row, 'synthesis');
    assert.equal(result.engine, 'js');
    assert.ok(Number.isFinite(result.metrics.rtf), stdout);
    assert.ok(result.seconds > 0 && result.audioSeconds > 0, stdout);
    assert.ok(Number.isFinite(result.peakRssMb), stdout);
    assert.ok(result.peakRssMb < 256, stdout);
  });
});

it('requires synthesis worker RTF to be strictly below real time', () => {
  assert.equal(passes('workerRtf', 0.9999, 1), true);
  assert.equal(passes('workerRtf', 1, 1), false);
});

describe('lowest settings publication', () => {
  it('requires both recognition speed cells to pass under the heap cap', () => {
    const limits = {
      recognition: { 'js-1': { rtf: 0.25 }, 'rust-1': { rtf: 0.25 } },
    };
    const fast = { metrics: { rtf: 0.22 }, capped: {} };
    const crashed = {
      ...fast,
      capped: { crashed: 'JavaScript heap out of memory' },
    };
    for (const [engine, column] of [
      ['js', 'js-1'],
      ['rust', 'rust-1'],
    ]) {
      const run = (result) =>
        judge({ recognition: { [engine]: result } }, limits).recognition[column]
          .status;
      assert.equal(run(fast), 'certified');
      assert.equal(run(crashed), 'failed');
    }
  });

  const dir = mkdtempSync(path.join(tmpdir(), 'lowest-settings-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  const cells = (status) => ({
    synthesis: {
      quality: { status: 'certified', metrics: {} },
      'js-1': { status, metrics: {} },
    },
  });
  const report = (status) => ({
    version: 1,
    measured: '2026-01-01T00:00:00.000Z',
    commit: '0123456789abcdef',
    command: 'node scripts/run-heavy.mjs --suite lowest',
    cpu: 'test CPU',
    node: 'v0.0.0',
    pinned: true,
    core: 0,
    limits: {},
    runs: {},
    cells: cells(status),
    regressions: [],
  });
  const reportJson = path.join(dir, REPORT_PATH.replace(/\.md$/u, '.json'));
  const files = () =>
    [path.join(dir, 'README.md'), path.join(dir, REPORT_PATH), reportJson]
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
  mkdirSync(path.dirname(reportJson), { recursive: true });
  mkdirSync(path.join(dir, 'measured'));
  writeFileSync(
    path.join(dir, 'README.md'),
    `# Fixture\n\n${README_START}\nold table\n${README_END}\n`
  );
  writeFileSync(path.join(dir, REPORT_PATH), '# Old report\n');
  writeFileSync(reportJson, JSON.stringify(report('certified')));
  writeFileSync(
    path.join(dir, 'measured', 'lowest-settings.json'),
    JSON.stringify(report('failed'))
  );
  const publish = (...extra) =>
    run(
      process.execPath,
      [
        SCRIPT,
        '--publish',
        path.join(dir, 'measured'),
        '--root',
        dir,
        ...extra,
      ],
      { cwd: ROOT }
    );

  it('refuses a regression', async () => {
    const before = files();
    await assert.rejects(publish(), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /synthesis\/js-1 \(failed\)/u);
      return true;
    });
    assert.equal(files(), before);
    await publish('--allow-regression', 'test');
    const written = files();
    assert.notEqual(written, before);
    assert.match(written, /## Regressions/u);
    assert.match(written, /synthesis \/ js-1 is failed.*Reason: test/u);
    const readme = readFileSync(path.join(dir, 'README.md'), 'utf8');
    assert.match(readme, /\| synthesis \| certified \| failed \|/u);
    assert.doesNotMatch(readme, /old table/u);
  });

  it('refreshes a pinned row and preserves other measurements', async () => {
    const measurement = (cpuRatio) => ({ metrics: { cpuRatio } });
    const limits = { 'js-1': { cpuRatio: 0.5 }, 'rust-1': { cpuRatio: 0.5 } };
    const original = {
      ...report('failed'),
      limits: { synthesis: limits, session: limits },
      runs: {
        synthesis: { js: measurement(0.3), rust: measurement(0.2) },
        session: { js: measurement(1), rust: measurement(2) },
      },
      cells: {},
    };
    const refresh = {
      ...original,
      commit: 'abcdef0123456789',
      command:
        'LOWEST_ROW=session node --test tests/heavy/lowest-settings.test.js',
      row: 'session',
      limit: null,
      runs: { session: { js: measurement(0.4) } },
    };
    const reportPath = path.join(dir, 'measured', 'lowest-settings.json');
    writeFileSync(reportJson, JSON.stringify(original));
    writeFileSync(reportPath, JSON.stringify(refresh));
    await assert.rejects(publish(), /Expected a complete, pinned measurement/u);
    refresh.runs.session.rust = measurement(0.35);
    writeFileSync(reportPath, JSON.stringify(refresh));
    await publish();
    const result = JSON.parse(readFileSync(reportJson, 'utf8'));
    assert.equal(result.commit, original.commit);
    assert.deepEqual(result.runs.synthesis, original.runs.synthesis);
    assert.deepEqual(result.runs.session, refresh.runs.session);
    assert.equal(result.rowMeasurements.session.commit, refresh.commit);
    assert.equal(result.rowMeasurements.session.pinned, true);
    assert.equal(result.rowMeasurements.session.limit, null);
    assert.match(
      readFileSync(path.join(dir, REPORT_PATH), 'utf8'),
      /Pinned with `taskset -c 0`\. Command `LOWEST_ROW=session/u
    );
    assert.equal(result.cells.session['js-1'].status, 'certified');
    assert.equal(result.cells.session['rust-1'].status, 'certified');
  });
  it('keeps the README table current', () => {
    const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const committed = JSON.parse(
      readFileSync(
        path.join(ROOT, REPORT_PATH.replace(/\.md$/u, '.json')),
        'utf8'
      )
    );
    assert.equal(
      replaceReadmeTable(readme, committed),
      readme,
      'run node scripts/lowest-settings.mjs --publish reports/heavy'
    );
  });
});
