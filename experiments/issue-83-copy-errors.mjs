/** Locate copy errors in the pitch contour, renderer and alignment. Unlicense. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { resample } from '../src/audio/resample.js';
import { loadGolden } from '../tests/helpers/golden.js';
import { copyRecording } from '../src/session/copy.js';
import { pitchTrack, f0Errors } from '../src/metrics/pitch.js';
import { trimSilence } from '../src/metrics/compare.js';
import { scaleRms } from '../src/metrics/distortion.js';
import { dtw } from '../src/metrics/dtw.js';
import { mfcc } from '../src/metrics/spectrum.js';

const rate = 8000;

function alignment(samples) {
  const trimmed = trimSilence(samples, rate);
  scaleRms(trimmed, trimmed);
  return {
    pitch: pitchTrack(trimmed, rate),
    cepstra: mfcc(trimmed, rate).map((f) => f.subarray(1)),
  };
}

function report(name, a, b) {
  const { frames, voicedFrames, rmseCents, gpe, vde } = f0Errors(a, b);
  const worst = [];
  for (let i = 0; i < frames; i++) {
    if (a[i] && b[i]) {
      worst.push({
        i,
        from: Math.round(a[i]),
        to: Math.round(b[i]),
        cents: Math.round(1200 * Math.log2(b[i] / a[i])),
      });
    }
  }
  worst.sort((x, y) => Math.abs(y.cents) - Math.abs(x.cents));
  console.log(
    name,
    JSON.stringify({
      frames,
      voicedFrames,
      rmseCents,
      gpe,
      vde,
      worst: worst.slice(0, 5),
    })
  );
  return rmseCents;
}

const ids = process.argv.slice(2);
assert.ok(ids.length, 'Supply one or more golden recording IDs');
for (const id of ids) {
  const item = loadGolden().find((x) => x.id === id);
  assert.ok(item, `Unknown golden recording ${id}`);
  const samples = resample(item.samples, item.sampleRate, rate);
  const copy = copyRecording(samples, rate, {
    tier: 'telephone',
    engine: 'js',
    trace: console.log,
  });
  const { score, metrics } = copy;
  if (process.env.SCORE_DIR) {
    writeFileSync(
      join(process.env.SCORE_DIR, `${item.id}-score.json`),
      JSON.stringify(score)
    );
  }
  console.log(
    id,
    score.language,
    score.ipa,
    metrics.timingError,
    metrics.timing,
    score.modes.map((m) => [m.notation, m.start, m.end, m.phonation])
  );
  const source = pitchTrack(samples, rate);
  const target = source.map(
    (_, i) => score.f0.values[Math.round(((i + 2) * score.f0.rate) / 100)] ?? 0
  );
  const output = pitchTrack(copy.samples, copy.sampleRate);
  report('imposition', source, target);
  report('render', target, output);
  report('chronological', source, output);
  const a = alignment(samples);
  const b = alignment(copy.samples);
  const { path } = dtw(a.cepstra, b.cepstra);
  const warped = [];
  for (const [i, j] of path) {
    warped[i] ??= b.pitch[j] ?? 0;
  }
  assert.equal(report('aligned', a.pitch, warped), metrics.f0.rmseCents);
}
