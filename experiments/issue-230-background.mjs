import { readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { reduceBackground } from '../src/session/copy-spectrum.js';
import { copyRecording } from '../src/session/copy.js';
import { relativeError } from './issue-230-levels.mjs';
const out = 'experiments/out/230';
const data = 'dev/log/issues/230/pulls/231/data';
const rate = 16000;
function mono(file) {
  const { samples, sampleRate } = decodeWav(readFileSync(file));
  return resample(samples, sampleRate, rate);
}
const raw = decodeWav(readFileSync(`${out}/yellow.wav`));
const yellow = resample(raw.samples, raw.sampleRate, rate);
const prefix = 400;
const count = (prefix * rate) / 1000;
const clip = (samples) => ({ samples, sampleRate: rate });
function measure(name, clean, mix, filtered) {
  const error = (samples) => relativeError(clip(clean), clip(samples));
  const rms = (samples) =>
    Math.sqrt(samples.slice(0, count).reduce((s, x) => s + x * x, 0) / count);
  console.log(
    JSON.stringify({
      name,
      errorIn: error(mix),
      errorOut: error(filtered),
      prefixReductionDb:
        name.includes('speech interval') || !rms(filtered)
          ? null
          : 20 * Math.log10(rms(mix) / rms(filtered)),
    })
  );
}
const word = mono(`${data}/LJ001-0004-book-0.19-reference.wav`);
const clean = new Float32Array(word.length + count);
clean.set(word, count);
const wind = yellow.slice(0, count);
const power = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0));
const repeated = Float32Array.from(clean, (_, i) => wind[i % count]);
for (const snr of [10, 20, 30]) {
  const volume = (power(clean) / power(repeated)) * 10 ** (-snr / 20);
  const mix = Float32Array.from(clean, (x, i) => x + volume * repeated[i]);
  measure(`wind ${snr} dB`, clean, mix, reduceBackground(mix, rate, prefix));
}
const filtered = resample(
  reduceBackground(raw.samples, raw.sampleRate, prefix),
  raw.sampleRate,
  rate
);
writeFileSync(`${out}/yellow-estimate.wav`, encodeWav(filtered, rate));
measure('yellow estimate against mixture', yellow, yellow, filtered);
if (process.argv.includes('--compare')) {
  const guided = mono(`${out}/yellow-cleaner.wav`);
  measure('yellow render against estimate', filtered, yellow, guided);
}

// Give the copier the mixture alone. Retain the uncorrupted word
// separately for evaluation and check the second take independently.
for (const id of ['LJ001-0004', 'LJ001-0007']) {
  const reference = mono(`${data}/${id}-book-0.19-reference.wav`);
  const target = new Float32Array(reference.length + count);
  target.set(reference, count);
  const background = Float32Array.from(target, (_, i) => wind[i % count]);
  const level = (power(target) / power(background)) * 0.1;
  const mix = Float32Array.from(target, (x, i) => x + level * background[i]);
  const save = (mode, samples) => {
    const wav = encodeWav(samples, rate);
    writeFileSync(`${out}/${id}-${mode}.wav`, wav);
    return decodeWav(wav).samples;
  };
  const input = save('wind', mix);
  const result = copyRecording(input, rate, {
    transcript: 'book',
    languages: ['en'],
    engine: 'js',
    tier: 'wideband',
    voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
    matchPaths: true,
    noisePrefixMs: prefix,
  });
  const output = save('reduced', result.samples);
  measure(`${id} full copy`, target, input, output);
  measure(
    `${id} speech interval`,
    reference,
    input.slice(count),
    output.slice(count)
  );
  console.log(JSON.stringify({ id, warnings: result.metrics.warnings }));
}
