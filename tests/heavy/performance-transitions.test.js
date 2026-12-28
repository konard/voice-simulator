/** Measure every directed change of audio tier on voiced and noisy speech. Unlicense. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { it } from 'test-anywhere';
import { AUDIO_TIERS, createEngine, planUtterance } from '../../src/index.js';
import {
  db,
  largestStep,
  rms,
  streamPlan,
} from '../helpers/adaptive-stream.js';
import { noRust } from '../helpers/rust-engine.js';
import { heavyLimit, writeReport } from './helpers/report.js';

const rate = 48000;
const at = (seconds) => Math.round(seconds * rate);
const tiers = AUDIO_TIERS.slice(0, heavyLimit(AUDIO_TIERS.length));
const command = 'npm run test:heavy -- --suite performance';
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();

function region(samples, start, end) {
  const levels = [];
  for (let i = start; i + at(0.005) <= end; i += at(0.005)) {
    levels.push(rms(samples, i, i + at(0.005)));
  }
  return { levels, step: largestStep(samples, start - 1, end + 1) };
}

async function measure(engine, ipa) {
  // Keep a stationary source on both sides of the join. Render each
  // uninterrupted control just once, at the same stream rate and seed.
  const plan = planUtterance(ipa, { durations: [0.38] });
  const plain = [];
  for (const { name } of tiers) {
    const { samples } = await streamPlan(engine, plan, plain.length);
    assert.ok(samples.every(Number.isFinite), name);
    plain.push(samples);
  }
  const rows = [];
  for (const [from, source] of tiers.entries()) {
    for (const [to, target] of tiers.entries()) {
      if (from === to) {
        continue;
      }
      const { samples, stream } = await streamPlan(engine, plan, from, {
        requests: [{ time: 0.18, level: to }],
      });
      const [change] = stream.switches;
      assert.equal(change?.level, to, `${source.name} to ${target.name}`);
      const start = at(change.at + stream.preroll);
      const end = start + at(stream.overlap);
      const join = region(samples, start, end);
      const a = region(plain[from], start, end);
      const b = region(plain[to], start, end);
      // Report short-window energy relative to the quieter control, and
      // the maximum sample step relative to the steeper control.
      const dips = join.levels.map((level, i) =>
        db(level / Math.min(a.levels[i], b.levels[i]))
      );
      rows.push({
        engine: engine.name,
        ipa,
        from: source.name,
        to: target.name,
        at: change.at,
        length: samples.length,
        expected: plain[from].length,
        finite: samples.every(Number.isFinite),
        minDb: Math.min(...dips),
        stepRatio: join.step / Math.max(a.step, b.step),
      });
    }
  }
  return rows;
}

it('measures continuity across every pair of tiers', async () => {
  const rows = [];
  for (const name of noRust ? ['js'] : ['js', 'rust']) {
    const engine = await createEngine({ engine: name, threads: 1 });
    assert.equal(engine.name, name);
    for (const ipa of ['aː', 'sː']) {
      rows.push(...(await measure(engine, ipa)));
    }
  }
  const invalid = rows.filter(
    (row) =>
      !row.finite ||
      row.length !== row.expected ||
      !Number.isFinite(row.minDb) ||
      !Number.isFinite(row.stepRatio) ||
      row.minDb < -40
  );
  const steps = rows.filter((row) => row.stepRatio > 1.5);
  const notes = [
    '# Tier changes',
    '',
    command,
    commit,
    '',
    `${rows.length} joins. ${invalid.length} invalid or missing audio. ${
      steps.length
    } sample steps above 1.5 times both controls.`,
  ];
  writeReport('performance-transitions', notes.join('\n'), {
    commit,
    command,
    rate,
    seed: 1,
    rows,
  });
  assert.deepEqual(invalid, []);
  assert.deepEqual(steps, []);
  assert.equal(
    rows.length,
    (noRust ? 2 : 4) * tiers.length * (tiers.length - 1)
  );
});
