/** Copy-synthesis objective gates on the public-domain golden set. Unlicense. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { it } from 'test-anywhere';
import { createEngine } from '../../src/engine/index.js';
import {
  COPY_TIERS,
  copyReportContext,
  formatCopyReport,
  measureTiers,
} from '../../scripts/copy-report.mjs';
import {
  copyRecording,
  compareRecordings,
  renderScore,
  resample,
} from '../../src/index.js';
import { loadGolden } from '../helpers/golden.js';
import { heavyLimit, writeReport } from './helpers/report.js';
import { copyFailures } from './helpers/copy-gates.js';
import { validDistance } from './helpers/voice-fit-report.js';

const thresholds = JSON.parse(
  readFileSync(new URL('./copy-thresholds.json', import.meta.url), 'utf8')
);
// A local checkout may have no Wasm. CI explicitly builds it for this suite.
const copyEngine = () =>
  createEngine({
    engine: process.env.REQUIRE_WASM === '1' ? 'rust' : 'auto',
    threads: 1,
  });
const golden = loadGolden().slice(0, heavyLimit(24));

it('copies the golden set', async () => {
  const engine = await copyEngine();
  const context = copyReportContext(
    'npm run test:heavy -- --suite copy',
    engine.name
  );
  const rows = [];
  for (const item of golden) {
    rows.push(...measureTiers(item, COPY_TIERS, { engine }));
  }
  const failures = copyFailures(rows, golden, COPY_TIERS, thresholds);
  writeReport('copy-synthesis', formatCopyReport(rows, context), {
    ...context,
    rows,
    failures,
    thresholds,
  });
  assert.equal(
    failures.length,
    0,
    `${failures.length} of ${rows.length} golden measurements failed. See copy-synthesis.json. First failure: ${JSON.stringify(failures[0])}`
  );
});

const whispery = golden.find((row) => row.id === 'en-02');
if (whispery) {
  it('compares syllable timing before accepting lower aspiration on en-02', () => {
    const events = [];
    const copy = copyRecording(
      resample(whispery.samples, whispery.sampleRate, 8000),
      8000,
      {
        tier: 'telephone',
        engine: 'js',
        trace: (event) => events.push(event),
      }
    );
    const timing = events.find(({ stage }) => stage === 'copy-timing');
    assert.ok(timing);
    assert.ok(Number.isFinite(timing.quieterMs));
    assert.ok(Number.isFinite(timing.standardMs));
    assert.equal(
      copy.metrics.timingError,
      Math.min(timing.quieterMs, timing.standardMs)
    );
    assert.deepEqual(copy.score.voice, copy.voice);
    assert.deepEqual(copy.recognition.voice, copy.voice);
    assert.deepEqual(
      renderScore(copy.score, { engine: 'js' }).samples,
      copy.samples
    );
  });
}

it('refinement helps', async () => {
  const engine = await copyEngine();
  const options = { engine, tier: 'medium' };
  const rows = golden.map((item) => {
    const { score, metrics } = copyRecording(item.samples, item.sampleRate, {
      ...options,
      refine: true,
    });
    // Both copies use the same recording analysis. Replay the base score
    // before the measured articulation tracks are applied.
    const base = renderScore({ ...score, articulation: undefined }, options);
    return {
      id: item.id,
      base: compareRecordings(item, base).lsd,
      refined: metrics.lsd,
    };
  });
  const improved = rows.filter(({ base, refined }) => refined < base).length;
  const lines = [
    '# Copy refinement',
    '',
    '| Recording | LSD before (dB) | LSD after (dB) |',
    '| --- | ---: | ---: |',
    ...rows.map(({ id, base, refined }) => `| ${id} | ${base} | ${refined} |`),
  ];
  writeReport('copy-refinement', lines.join('\n'), { rows, improved });
  assert.ok(
    rows.every(
      ({ base, refined }) => validDistance(base) && validDistance(refined)
    ),
    'Invalid spectral distance in copy-refinement.json'
  );
  assert.ok(
    validDistance(thresholds.refinementMissRate) &&
      thresholds.refinementMissRate <= 1,
    'Invalid copy threshold for refinementMissRate'
  );
  assert.ok(
    (rows.length - improved) / rows.length <= thresholds.refinementMissRate,
    `${improved}/${rows.length} recordings improved`
  );
});
