// Match pitch and voicing after the per-phone filter. The second sentence
// never participates in selection. Only existing physical controls vary.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { synthesize } from '../src/synthesize.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { relativeError, report } from './issue-230-levels.mjs';
const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const [{ id, text }, held] = JSON.parse(readFileSync(`${data}/speech.json`));
const input = (name) => decodeWav(readFileSync(`${data}/${name}.wav`));
const base = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
).head;
const table = JSON.parse(readFileSync('examples/issue-230/phones.json'));
const reference = input(id);
const target = report(reference);
let best;
function evaluate(settings, sentence, recording) {
  const head = { ...base, ...settings };
  const draft = synthesize(sentence, {
    head,
    lang: 'en',
    tier: 'wideband',
    engine: 'js',
  });
  const audio = applyReaderResponse(draft, table);
  const { lsd, mcd, f0, duration } = compareRecordings(recording, audio, {
    formants: false,
  });
  const { pitchPercentiles, voiced } = report(audio);
  const median = Math.abs(
    Math.log2(pitchPercentiles[1] / target.pitchPercentiles[1])
  );
  const cost =
    lsd +
    mcd / 10 +
    f0.rmseCents / 100 +
    5 * f0.vde +
    5 * median +
    5 * Math.abs(voiced - target.voiced) +
    5 * Math.abs(Math.log(duration.ratio));
  const metrics = {
    lsd,
    mcd,
    f0: f0.rmseCents,
    vde: f0.vde,
    duration: duration.ratio,
    pitchPercentiles,
    voiced,
    relativeError: relativeError(recording, audio),
  };
  return { metrics, cost, audio };
}
function trial(settings) {
  const { metrics, cost, audio } = evaluate(settings, text, reference);
  console.log(JSON.stringify({ id, settings, cost, ...metrics }));
  if (!best || cost < best.cost) {
    best = { settings, cost, audio };
  }
}
trial({});
for (const pitch of [181, 190, 198]) {
  for (const accentStrength of [0.5, 1, 1.5]) {
    trial({ pitch, accentStrength, intrinsicPitch: 1.5 });
  }
}
for (const [key, values] of Object.entries({
  declination: [1, 3, 4],
  pitchRange: [3, 4.5, 7.5],
  jitter: [0.9, 1.7],
  shimmer: [5, 8],
  larynxPitch: [0.4, 0.8],
  speechRate: [1, 1.05],
})) {
  const start = best.settings;
  for (const value of values) {
    trial({ ...start, [key]: value });
  }
}
const { settings, audio } = best;
const result = evaluate(settings, held.text, input(held.id));
console.log(JSON.stringify({ id: held.id, settings, ...result.metrics }));
for (const [name, signal] of [
  [id, audio],
  [held.id, result.audio],
]) {
  writeFileSync(
    `${out}/${name}-expression.wav`,
    encodeWav(signal.samples, signal.sampleRate)
  );
}
writeFileSync(`${out}/expression.json`, JSON.stringify(settings));
