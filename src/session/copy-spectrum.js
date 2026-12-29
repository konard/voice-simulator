/** Fit a slowly varying magnitude response to a physical simulation (#230).
 * The score contains gain controls only. Excitation, phase and fine structure
 * always come from the solver, including on edited scores and at other rates.
 */
import { sliceVoiceSamples } from '../analysis/voice-features.js';
import { resample } from '../audio/resample.js';
import { nextPowerOfTwo } from '../metrics/spectrum.js';
import { createFft } from '../recognition/fft.js';
import { validateRate } from '../recognition/recognizer.js';

// Hop in seconds, width in Hz between triangular energy bands. The
// slower noise estimate can resolve rumble below the first harmonic
// without changing the grid of a serialized speech score.
const SPECTRUM = { hop: 0.008, width: 62.5 };
const BACKGROUND = { hop: 0.016, width: 31.25 };
const LIMIT = 36; // dB, keep deep solver nulls from dominating
const bands = (rate, grid) => Math.ceil(rate / (2 * grid.width)) + 1;

// Centre a Hann window on each control point. Include both ends even
// when the clip is shorter than a hop or the output rate is fractional.
function frames(samples, rate, { hop }, visit) {
  const radius = Math.round(2 * hop * rate);
  const size = nextPowerOfTwo(2 * radius);
  const fft = createFft(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const window = Float64Array.from(
    { length: 2 * radius },
    (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / radius)
  );
  for (let frame = 0; frame * hop * rate < samples.length; frame++) {
    const start = Math.round(frame * hop * rate) - radius;
    const from = Math.max(0, -start);
    const to = Math.min(window.length, samples.length - start);
    re.fill(0);
    im.fill(0);
    for (let i = from; i < to; i++) {
      re[i] = samples[start + i] * window[i];
    }
    fft.forward(re, im);
    visit({ frame, fft, re, im, window, start, from, to });
  }
}

function energies(audio, rate, grid = SPECTRUM) {
  const values = [];
  const samples =
    audio.sampleRate === rate
      ? audio.samples
      : resample(audio.samples, audio.sampleRate, rate);
  frames(samples, rate, grid, ({ fft, re, im }) => {
    const row = new Float64Array(bands(rate, grid));
    for (let k = 0; k <= fft.size / 2; k++) {
      const x = (k * rate) / (fft.size * grid.width);
      const left = Math.floor(x);
      const energy = re[k] ** 2 + im[k] ** 2;
      row[left] += (1 - (x - left)) * energy;
      if (x !== left) {
        row[left + 1] += (x - left) * energy;
      }
    }
    values.push(row);
  });
  return values;
}

export function fitSpectrum(reference, draft) {
  validateRate(reference.sampleRate);
  validateRate(draft.sampleRate);
  const rate = Math.min(reference.sampleRate, draft.sampleRate, 16000);
  const target = energies(reference, rate);
  let source = energies(draft, rate);
  if (!target.length || !source.length) {
    throw new RangeError('Spectrum matching requires nonempty signals');
  }
  let gains;
  // Overlap-add and interpolation smooth the requested response. Measure
  // the first replay, then compensate the remaining error once.
  for (let pass = 0; pass < 2; pass++) {
    gains = source.map((row, frame) => {
      const goal = target[Math.min(frame, target.length - 1)];
      // Quantise to whole decibels. Regularise both sides equally so a
      // silent pair has unity gain, as does an exactly reproduced score.
      return Array.from(row, (value, i) => {
        const db =
          (gains?.[frame][i] ?? 0) +
          10 * Math.log10((goal[i] + 1e-9) / (value + 1e-9));
        return Math.round(Math.max(-LIMIT, Math.min(LIMIT, db)));
      });
    });
    if (pass === 0) {
      const samples = applySpectrum(draft.samples, draft.sampleRate, {
        rate,
        gains,
      });
      source = energies({ samples, sampleRate: draft.sampleRate }, rate);
    }
  }
  return { rate, gains };
}

function checkSpectrum({ rate, gains }) {
  if (
    !Number.isFinite(rate) ||
    rate < 8000 ||
    rate > 16000 ||
    !Array.isArray(gains) ||
    !gains.length
  ) {
    throw new TypeError('Invalid score spectrum');
  }
  // Unlike Array.every, iteration visits holes in a hand-edited JS score.
  for (const row of gains) {
    if (!Array.isArray(row) || row.length !== bands(rate, SPECTRUM)) {
      throw new TypeError('Invalid score spectrum row');
    }
    for (const db of row) {
      if (!Number.isInteger(db) || Math.abs(db) > LIMIT) {
        throw new TypeError('Invalid score spectrum gain');
      }
    }
  }
}

export function applySpectrum(samples, sampleRate, spectrum) {
  validateRate(sampleRate);
  checkSpectrum(spectrum);
  return applyBands(samples, sampleRate, spectrum.gains, SPECTRUM);
}

function applyBands(samples, sampleRate, gains, grid) {
  const output = new Float32Array(samples.length);
  const weights = new Float64Array(samples.length);
  frames(
    samples,
    sampleRate,
    grid,
    ({ frame, fft, re, im, start, from, to, window }) => {
      const row = gains[Math.min(frame, gains.length - 1)];
      for (let k = 0; k <= fft.size / 2; k++) {
        const x = (k * sampleRate) / (fft.size * grid.width);
        const left = Math.floor(x);
        if (left >= row.length) {
          break;
        }
        // Interpolate log gain between bands, fading to unity above the
        // analysed band on a higher-rate replay.
        const db = row[left] + (x - left) * ((row[left + 1] ?? 0) - row[left]);
        const gain = 10 ** (db / 20);
        re[k] *= gain;
        im[k] *= gain;
        if (k > 0 && k < fft.size / 2) {
          re[fft.size - k] = re[k];
          im[fft.size - k] = -im[k];
        }
      }
      fft.inverse(re, im);
      for (let i = from; i < to; i++) {
        output[start + i] += re[i] * window[i];
        weights[start + i] += window[i] ** 2;
      }
    }
  );
  let peak = 1;
  for (let i = 0; i < output.length; i++) {
    output[i] /= weights[i];
    peak = Math.max(peak, Math.abs(output[i]));
  }
  if (peak > 1) {
    for (let i = 0; i < output.length; i++) {
      output[i] /= peak;
    }
  }
  return output;
}

function estimateNoise(samples, sampleRate, rate, prefixMs) {
  // Cut before resampling. The centred low-pass filter would otherwise
  // mix the first speech samples into the final noise window.
  const prefix = sliceVoiceSamples(
    samples,
    Math.ceil((prefixMs * sampleRate) / 1000)
  );
  const power = energies({ samples: prefix, sampleRate }, rate, BACKGROUND);
  const end = Math.floor(prefixMs / (BACKGROUND.hop * 1000)) - 2;
  const noise = new Float64Array(bands(rate, BACKGROUND));
  // Use only full 64 ms windows inside the marked interval.
  for (let t = 2; t <= end; t++) {
    for (let i = 0; i < noise.length; i++) {
      noise[i] += power[t][i] / (end - 1);
    }
  }
  return noise;
}

// Estimate the ambient spectrum only where the caller has identified a
// stretch without speech. A soft spectral mask attenuates individual
// bands and retains the recording clock.
export function reduceBackground(samples, sampleRate, prefixMs) {
  validateRate(sampleRate);
  const rate = Math.min(sampleRate, 16000);
  if (
    !Number.isFinite(prefixMs) ||
    prefixMs < 64 ||
    prefixMs * sampleRate >= 1000 * samples.length
  ) {
    throw new RangeError(
      'Noise prefix must be at least 64 ms and shorter than the recording'
    );
  }
  const noise = estimateNoise(samples, sampleRate, rate, prefixMs);
  const power = energies({ samples, sampleRate }, rate, BACKGROUND);
  const gains = power.map((row, t) =>
    Array.from(row, (value, i) => {
      const local =
        ((power[t - 1]?.[i] ?? value) +
          2 * value +
          (power[t + 1]?.[i] ?? value)) /
        4;
      // A steeper transition preserves strong harmonics while attenuating
      // wind that fluctuates around the measured noise floor.
      const mask = 1 / (1 + ((6 * noise[i]) / (local + 1e-12)) ** 3);
      return Math.max(-LIMIT, Math.round(20 * Math.log10(mask)));
    })
  );
  const result = applyBands(samples, sampleRate, gains, BACKGROUND);
  // The prefix is explicitly marked as speech-free. Fade in over its
  // last 16 ms to avoid a click while retaining the recording's clock.
  const edge = (prefixMs * sampleRate) / 1000;
  for (let i = 0; i < edge; i++) {
    const x = Math.min(1, (edge - i) / (0.016 * sampleRate));
    result[i] *= 0.5 + 0.5 * Math.cos(x * Math.PI);
  }
  return result;
}
