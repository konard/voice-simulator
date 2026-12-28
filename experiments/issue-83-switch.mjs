/** Compare unsplit and pause-separated word recognition on real speech.
 * Usage: node experiments/issue-83-switch.mjs en-01 ru-01
 * Reads the public-domain golden set locally. Unlicense. */
import { loadGolden } from '../tests/helpers/golden.js';
import { recognize, resample } from '../src/index.js';
import { scoreOutput } from './issue-83-recognition.mjs';

const ids = process.argv.slice(2);
const data = loadGolden();
const rate = 16000;
const choices = ids.length ? ids : ['en-01', 'ru-01'];
const clips = choices.map((id) => {
  const row = data.find((item) => item.id === id);
  if (!row) {
    throw new Error(`Unknown golden id: ${id}`);
  }
  return { ...row, samples: resample(row.samples, row.sampleRate, rate) };
});
const opts = {
  engine: 'js',
  level: 'medium',
  languages: ['en', 'ru', 'hi', 'zh'],
};
const samples = new Float32Array(
  clips.reduce((n, clip) => n + clip.samples.length, 0) +
    ((clips.length - 1) * rate) / 2
);
let offset = 0;
for (const clip of clips) {
  const one = recognize(clip.samples, rate, opts);
  clip.start = offset / rate;
  samples.set(clip.samples, offset);
  offset += clip.samples.length;
  clip.end = offset / rate;
  offset += rate / 2;
  console.log(clip.id, one.languages, one.words.length);
}
for (const unsplit of [true, false]) {
  const result = recognize(samples, rate, { ...opts, unsplit });
  const scored = clips.map((clip) =>
    scoreOutput(result, clip.lang, clip.start, clip.end)
  );
  console.log(JSON.stringify({ unsplit, languages: result.languages, scored }));
}
