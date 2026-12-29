// Listen to the archive in marked intervals or between candidate word
// boundaries. Insert silence only in the temporary listening copy.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { boundaries } from './issue-230-boundaries.mjs';
const [id, begin = '0', finish, spacing = '0'] = process.argv.slice(2);
const out = 'experiments/out/230';
const file = id.startsWith('LJ') ? 'dev/log/issues/230/pulls/231/data' : out;
const { samples, sampleRate } = decodeWav(readFileSync(`${file}/${id}.wav`));
const rate = 16000;
const signal = resample(samples, sampleRate, rate);
if (begin === 'words') {
  const phrases = boundaries()[id];
  let audio = [];
  let i = 0;
  function flush() {
    writeFileSync(`${out}/${id}-audit-${i}.wav`, encodeWav(audio, rate));
    i++;
    audio = [];
  }
  for (const words of phrases) {
    for (const { text, start, end } of words) {
      if (audio.length + (end - start) * 16 > 14 * rate) {
        flush();
      }
      if (!audio.length) {
        process.stdout.write(`\n${i} `);
      }
      process.stdout.write(`${text} `);
      for (let j = start * 16; j < end * 16; j++) {
        audio.push(signal[j] ?? 0);
      }
      audio.push(...new Array(3200).fill(0));
    }
  }
  flush();
  console.log();
  process.exit(0);
}
const end = finish
  ? Math.min(+finish, signal.length / rate)
  : signal.length / rate;
const cuts = begin.includes(',') ? begin.split(',').map(Number) : [+begin];
if (
  cuts.length > 100 ||
  !cuts.every((t, i) => t >= 0 && t < end && (!i || t > cuts[i - 1])) ||
  end - cuts[0] > 13 ||
  (+spacing && +spacing < 0.05)
) {
  throw new Error(
    'Use increasing cuts within a 13 s excerpt, separated by at least 50 ms for periodic markers'
  );
}
if (+spacing) {
  for (let t = cuts[0] + Number(spacing); t < end; t += Number(spacing)) {
    cuts.push(t);
  }
}
cuts.push(end);
const start = cuts[0];
const audio = [];
for (let i = 1; i < cuts.length; i++) {
  const a = Math.round(cuts[i - 1] * rate);
  const b = Math.round(cuts[i] * rate);
  for (let j = a; j < b; j++) {
    audio.push(signal[j]);
  }
  if (i < cuts.length - 1) {
    audio.push(...new Array(3200).fill(0));
  }
}
const levels = [];
for (let i = Math.round(rate * start); i < end * rate; i += 320) {
  let power = 0;
  for (let k = 0; k < 320; k++) {
    power += (signal[i + k] ?? 0) ** 2;
  }
  levels.push(10 * Math.log10(1e-10 + power / 320));
}
const top = Math.max(...levels);
const text = levels
  .map((v) => ' .:-+*#%@'[Math.max(0, 8 + Math.round((v - top) / 4.5))])
  .join('');
for (let i = 0; i < text.length; i += 50) {
  console.log(
    (start + i / 50).toFixed(2),
    text
      .slice(i, i + 50)
      .match(/.{1,10}/g)
      .join('|')
  );
}
writeFileSync(`${out}/audit.wav`, encodeWav(audio, rate));
