// Fit only the calibration sentence. Keep the physical head portable to all solvers.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { presetHeadConfig } from '../src/head-config.js';
import { synthesize } from '../src/synthesize.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { saveVoice } from '../src/voice-file.js';
import { report } from './issue-230-levels.mjs';
const path = 'dev/log/issues/230/pulls/231/data';
const output = 'experiments/out/230';
const [{ id, text }] = JSON.parse(readFileSync(`${path}/speech.json`));
mkdirSync(output, { recursive: true });
const reference = decodeWav(readFileSync(`${path}/${id}.wav`));
const target = report(reference);
const reader = presetHeadConfig('female');
let best;
function trial(settings) {
  const head = { ...reader, ...settings };
  const audio = synthesize(text, {
    lang: 'en',
    tier: 'wideband',
    head,
    engine: 'js',
  });
  const levels = report(audio);
  const { lsd, mcd, f0, duration } = compareRecordings(reference, audio, {
    formants: false,
  });
  const distance = Math.sqrt(
    levels.bandDb.reduce((sum, x, i) => sum + (x - target.bandDb[i]) ** 2, 0) /
      levels.bandDb.length
  );
  const cost =
    distance +
    lsd +
    mcd / 10 +
    f0.rmseCents / 200 +
    10 * Math.abs(Math.log(duration.ratio)) +
    5 * Math.abs(levels.voiced - target.voiced);
  console.log(
    JSON.stringify({
      cost,
      distance,
      lsd,
      mcd,
      cents: f0.rmseCents,
      duration: duration.ratio,
      ...levels,
      settings,
    })
  );
  if (!best || cost < best.cost) {
    best = { settings, cost };
    writeFileSync(
      `${output}/reader.json`,
      `${JSON.stringify(saveVoice(head), null, 2)}\n`
    );
    writeFileSync(
      `${output}/tuned.wav`,
      encodeWav(audio.samples, audio.sampleRate)
    );
  }
}
trial({});
const start = {
  pitch: 190,
  pitchRange: 5,
  speechRate: 1.1,
  tenseness: 0.8,
  fricationLevel: 2.5,
  articulationSpeed: 1.3,
};
trial(start);
trial({
  ...start,
  tenseness: 0.95,
  breathiness: 0.42,
  fricationGain: 1.1,
  transientGain: 0.000015,
  glottalChink: 0.5,
  aspirationLevel: 2,
});
trial({
  ...start,
  tenseness: 0.75,
  breathiness: 0.14,
  fricationGain: 1.1,
  transientGain: 0.000015,
  wallLoss: 0.5,
});
for (const [key, values] of Object.entries({
  tenseness: [0.65, 0.85, 1],
  breathiness: [0.1, 0.32, 0.5],
  fricationGain: [0.9, 1.2],
  wallLoss: [0.25, 1.5],
  nasalCoupling: [0.5, 1.3],
  outputGain: [0.6, 1.3],
  jawRange: [1.1, 1.3],
  pitchRange: [3.5, 6],
  speedVoicing: [1.5, 2],
  coarticulation: [0.6, 1.4],
  accentStrength: [0.7, 1.5],
  declination: [1, 4],
  pitch: [182, 198],
})) {
  for (const value of values) {
    trial({ ...best.settings, [key]: value });
  }
}
