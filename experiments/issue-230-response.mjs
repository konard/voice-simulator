// Calibrate a single, time-independent radiation/recording response on LJ037.
// Measure the same response on new text with no alignment or target at render time.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { powerFrames } from '../src/metrics/spectrum.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { synthesize } from '../src/synthesize.js';
import { applySpectrum } from '../src/session/copy-spectrum.js';
import { relativeError } from './issue-230-levels.mjs';
const base = 'dev/log/issues/230/pulls/231/data';
const output = 'experiments/out/230';
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const rows = JSON.parse(readFileSync(`${base}/speech.json`));
function longTerm(audio, spacing) {
  const frames = powerFrames(
    resample(audio.samples, audio.sampleRate, 16000),
    16000
  );
  const sums = new Float64Array(8000 / spacing + 1);
  for (const frame of frames) {
    for (let j = 0; j < frame.length; j++) {
      const x = (j * 8000) / ((frame.length - 1) * spacing);
      const left = Math.floor(x);
      sums[left] += frame[j] * (1 - (x - left));
      sums[Math.ceil(x)] += frame[j] * (x - left);
    }
  }
  return sums.map((value) => 10 * Math.log10(1e-8 + value / frames.length));
}
function fit(reference, audio, spacing, strength) {
  const model = longTerm(audio, spacing);
  const diff = longTerm(reference, spacing).map((value, i) =>
    Math.min(12, Math.max(-12, value - model[i]))
  );
  return {
    rate: 16000,
    gains: [
      Array.from({ length: 129 }, (_, i) => {
        const x = (i * 62.5) / spacing;
        const left = Math.floor(x);
        return Math.round(
          (diff[left] + (x - left) * (diff[Math.ceil(x)] - diff[left])) *
            strength
        );
      }),
    ],
  };
}
let best;
for (const { id, text, role } of rows) {
  const audio = synthesize(text, {
    head,
    tier: 'wideband',
    lang: 'en',
    engine: 'js',
  });
  const reference = decodeWav(readFileSync(`${base}/${id}.wav`));
  function evaluate(spectrum, settings) {
    const test = {
      samples: applySpectrum(audio.samples, audio.sampleRate, spectrum),
      sampleRate: audio.sampleRate,
    };
    const { lsd, mcd, f0 } = compareRecordings(reference, test, {
      formants: false,
    });
    const cost = lsd + mcd / 10 + f0.rmseCents / 500;
    console.log(
      JSON.stringify({
        id,
        ...settings,
        lsd,
        mcd,
        f0: f0.rmseCents,
        cost,
        relativeError: relativeError(reference, test),
      })
    );
    return { cost, test, spectrum, settings };
  }
  if (role === 'calibration') {
    for (const spacing of [250, 500, 1000]) {
      for (const strength of [0, 0.5, 1]) {
        const candidate = evaluate(fit(reference, audio, spacing, strength), {
          spacing,
          strength,
        });
        if (!best || candidate.cost < best.cost) {
          best = candidate;
        }
      }
    }
    writeFileSync(`${output}/response.json`, JSON.stringify(best.spectrum));
  } else {
    const { test } = evaluate(best.spectrum, best.settings);
    writeFileSync(
      `${output}/response.wav`,
      encodeWav(test.samples, test.sampleRate)
    );
  }
}
