/** Compare source noise and pitch candidates at one frame. Unlicense. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scorePlan, renderScore } from '../src/session/score.js';
import {
  yinPitch,
  voiceAnalysisInput,
  createYinWorkspace,
} from '../src/analysis/voice-features.js';
import { pitchTrack } from '../src/metrics/pitch.js';
import { loadGolden } from '../tests/helpers/golden.js';
import { resample } from '../src/audio/resample.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { modalSource } from '../src/session/copy-source.js';

const [file, id, point] = process.argv.slice(2);
const score = JSON.parse(readFileSync(file, 'utf8'));
const item = loadGolden().find((x) => x.id === id);
const ref = {
  samples: resample(item.samples, item.sampleRate, 8000),
  sampleRate: 8000,
};
const t = Number(point);
assert.ok(
  t >= 0.03 && t + 0.07 <= score.duration,
  'Choose a time with room for the 100 ms window'
);
const { channels, frameRate } = scorePlan(score);
console.log(
  score.voice.folds,
  frameRate,
  Object.fromEntries(
    [
      'f0',
      'whisper',
      'creak',
      'loudness',
      'voicing',
      'tension',
      'harsh',
      'breath',
    ].map((k) => [k, channels[k]?.[Math.round(t * frameRate)]])
  )
);
const without = score.modes.filter((m) => !m.phonation?.whisper);
for (const [label, x] of [
  ['ref', null],
  ['default', {}],
  ...[1, 0.5, 0.25, 0.125].map((aspirationLevel) => [
    aspirationLevel,
    {
      voice: {
        ...score.voice,
        breathing: { ...score.voice.breathing, aspirationLevel },
      },
    },
  ]),
  ['no whisper', { modes: without }],
  ['no modes', { modes: [] }],
  ['both', { modes: [], voice: modalSource(score.voice) }],
]) {
  const out = x ? renderScore({ ...score, ...x }) : ref;
  const { samples, sampleRate: r } = voiceAnalysisInput(
    out.samples,
    out.sampleRate
  );
  const norm = createYinWorkspace(r);
  const pitch = yinPitch(
    samples,
    Math.round(t * r),
    Math.round(r * 0.04),
    r,
    norm
  );
  const { f0, lsd, mcd } = compareRecordings(ref, out, { formants: false });
  const strengths = [];
  for (let hz = 40; hz < 3900; hz += 2) {
    let re = 0,
      im = 0;
    for (let j = 0; j < 800; j++) {
      const val =
        out.samples[Math.round(t * 8000) - 240 + j] *
        (1 - Math.cos((2 * Math.PI * j) / 800));
      re += val * Math.cos((2 * Math.PI * hz * j) / 8000);
      im += val * Math.sin((2 * Math.PI * hz * j) / 8000);
    }
    strengths.push({ hz, db: 20 * Math.log10(Math.hypot(re, im)) });
  }
  const peaks = strengths
    .filter(
      (p, i) => p.db > strengths[i - 1]?.db && p.db > strengths[i + 1]?.db
    )
    .sort((a, b) => b.db - a.db)
    .slice(0, 5);
  const lags = Array.from(norm, (v, i) => [i, v])
    .filter(
      ([i, v]) => i >= 13 && v < norm[i - 1] && v < norm[i + 1] && v < 0.5
    )
    .map(([i, v]) => [i, Math.round(v * 100)]);
  console.log(
    label,
    Math.round(pitch.f0),
    lags,
    peaks.map((p) => p.hz),
    Math.round(f0.rmseCents),
    f0.vde.toFixed(2),
    mcd.toFixed(2),
    lsd.toFixed(2),
    pitchTrack(out.samples, out.sampleRate)[Math.round(t * 100)]
  );
}
