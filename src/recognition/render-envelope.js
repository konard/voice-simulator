/** Unlicense. Offline spectral envelope for residual tract coloration.
 * Only band powers survive analysis. Excitation, phase and fine spectral
 * structure come from the physical renderer, including its noise seed.
 */
import {
  frameSettings,
  melFilterbank,
  powerFrames,
} from '../metrics/spectrum.js';
import { createFft } from './fft.js';

const BANDS = 40;
function bankFor(size, rate) {
  return melFilterbank(BANDS, size, rate).map((filter) => {
    const first = filter.findIndex((x) => x > 0);
    return {
      first,
      weights: filter.subarray(first, filter.findLastIndex((x) => x > 0) + 1),
    };
  });
}
function bandPower(power, { first, weights }) {
  let sum = 0;
  for (let k = 0; k < weights.length; k++) {
    sum += weights[k] * power[first + k];
  }
  return sum;
}
export function renderEnvelope(frames) {
  const { rate, samples, sampleCount } = frames;
  const { size } = frameSettings(rate);
  const bank = bankFor(size, rate);
  const rows = powerFrames(samples.subarray(0, sampleCount), rate);
  const bands = new Float32Array(rows.length * BANDS);
  for (let t = 0; t < rows.length; t++) {
    for (let b = 0; b < BANDS; b++) {
      bands[t * BANDS + b] = bandPower(rows[t], bank[b]);
    }
  }
  return { rate, bands };
}

// Project each spectrum onto the observed band energies. Adjacent filters
// share bins, so recompute gains after each overlap-add pass.
function equalize({ re, im, power, gain, bank }, bands, offset) {
  gain.fill(0);
  for (let k = 0; k < power.length; k++) {
    power[k] = re[k] ** 2 + im[k] ** 2;
  }
  for (let b = 0; b < BANDS; b++) {
    const band = bank[b];
    const scale = Math.sqrt(
      bands[offset + b] / (1e-16 + bandPower(power, band))
    );
    const { first, weights } = band;
    for (let k = 0; k < weights.length; k++) {
      gain[first + k] += weights[k] * scale;
    }
  }
  gain[0] = gain[1];
  gain[gain.length - 1] = gain[gain.length - 2];
  for (let k = 0; k < re.length; k++) {
    const factor = gain[Math.min(k, re.length - k)];
    re[k] *= factor;
    im[k] *= factor;
  }
}
export function applyRenderEnvelope(samples, rate, envelope) {
  if (!envelope || envelope.rate !== rate) {
    return samples;
  }
  const { bands } = envelope;
  const { length, hop, size } = frameSettings(rate);
  const count = bands.length / BANDS;
  if (!count || (count - 1) * hop + length > samples.length) {
    return samples;
  }
  const window = Float64Array.from(
    { length },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length)
  );
  const fft = createFft(size);
  const re = new Float64Array(size),
    im = new Float64Array(size);
  const power = new Float64Array(size / 2 + 1);
  const work = {
    re,
    im,
    power,
    gain: new Float64Array(power.length),
    bank: bankFor(size, rate),
  };
  const sum = new Float64Array(samples.length);
  const norm = new Float64Array(samples.length);
  for (let t = 0; t < count; t++) {
    for (let j = 0; j < length; j++) {
      norm[t * hop + j] += window[j] ** 2;
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    sum.fill(0);
    for (let t = 0; t < count; t++) {
      const start = t * hop;
      im.fill(0);
      re.fill(0, length);
      for (let j = 0; j < length; j++) {
        re[j] = window[j] * samples[start + j];
      }
      fft.forward(re, im);
      equalize(work, bands, t * BANDS);
      fft.inverse(re, im);
      for (let j = 0; j < length; j++) {
        sum[start + j] += window[j] * re[j];
      }
    }
    for (let j = 0; j < samples.length; j++) {
      if (norm[j] > 0) {
        samples[j] = Math.max(-1, Math.min(1, sum[j] / Math.max(0.1, norm[j])));
      }
    }
  }
  return samples;
}
