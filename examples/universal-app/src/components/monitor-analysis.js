import {
  createFft,
  estimateFormants,
  pitchTrack,
  rms,
} from '../../../../src/index.js';
import { audioWindow } from './monitor-data.js';

export const HISTORY = 50;
export const HOP = 0.04;
export const BANDS = 256;
export const FLOOR_DB = -90;
export const upperHz = (rate) => Math.min(8000, rate / 2);

// One-sided peak amplitude in dBFS. A full-scale bin-centred sine is
// 0 dBFS after removing the coherent gain of the Hann window.
export function spectrum(samples, rate) {
  const count = Math.min(4096, samples.length);
  // Zero-pad enough to avoid empty display bands at high stream rates.
  const resolution = (BANDS * rate) / upperHz(rate);
  const size = 2 ** Math.ceil(Math.log2(Math.max(resolution, count)));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let gain = 0;
  for (let i = 0; i < count; i++) {
    const weight = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count);
    gain += weight;
    re[i] = samples[samples.length - count + i] * weight;
  }
  createFft(size).forward(re, im);
  const bands = new Float32Array(BANDS).fill(FLOOR_DB);
  const highest = (upperHz(rate) * size) / rate;
  for (let k = 0; k <= highest; k++) {
    const scale = k === 0 || k === size / 2 ? 1 : 2;
    const db =
      20 * Math.log10((scale * Math.hypot(re[k], im[k])) / (gain || 1));
    const index = Math.min(BANDS - 1, Math.floor((k * BANDS) / highest));
    bands[index] = Math.min(0, Math.max(bands[index], db));
  }
  return bands;
}

export function analyzeFrame(samples, rate, options) {
  const bands = options.frequency ? spectrum(samples, rate) : null;
  const pitch =
    options.period && rms(samples) > 1e-5
      ? pitchTrack(samples, rate, { hop: 0.05 })[0]
      : 0;
  const formants =
    options.vowels && pitch
      ? estimateFormants(samples, rate, { duration: HOP, count: 2 })
      : [];
  return { bands, pitch, formants };
}

// One cache per job and view selection. Backfill after a seek in small
// batches so a seek never requests a whole spectrogram in one frame.
export function updateHistory(cache, job, time, options) {
  const last = Math.floor(time / HOP + 1e-8);
  for (const key of cache.keys()) {
    if (key > last || key <= last - HISTORY) {
      cache.delete(key);
    }
  }
  let budget = 3;
  let pending = false;
  const frames = Array(HISTORY).fill(null);
  for (let i = HISTORY - 1; i >= 0; i--) {
    const key = last - (HISTORY - 1 - i);
    if (key <= 0) {
      break;
    }
    if (!cache.has(key)) {
      if (!budget) {
        pending = true;
        continue;
      }
      const samples = audioWindow(job, key * HOP);
      cache.set(
        key,
        samples ? analyzeFrame(samples, job.sampleRate, options) : null
      );
      budget--;
    }
    frames[i] = cache.get(key);
  }
  return { frames, pending };
}

export function vowelPoint([f1, f2]) {
  if (!(f1 >= 0 && f1 <= 1500 && f2 >= 0 && f2 <= 4000)) {
    return null;
  }
  return { x: 320 * (1 - f2 / 4000), y: (140 * f1) / 1500 };
}

export function pitchLine(frames) {
  let d = '';
  let connected = false;
  frames.forEach((frame, i) => {
    if (!frame?.pitch) {
      connected = false;
      return;
    }
    const x = (320 * (i + 0.5)) / HISTORY;
    const y = (140 * Math.log(700 / frame.pitch)) / Math.log(700 / 50);
    d += `${connected ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}h0.1`;
    connected = true;
  });
  return d;
}
