import { resample } from '../src/audio/resample.js';
import { pitchTrack } from '../src/metrics/pitch.js';
import { powerFrames } from '../src/metrics/spectrum.js';

// Keep the noise-only prefix out of the SNR and never reuse its samples
// under speech. Callers supply headroom and a reference at the same rate.
export function mixAtSnr(reference, noise, offset, snr) {
  if (noise.length < offset + reference.length) {
    throw new RangeError('Not enough noise to cover the speech interval');
  }
  const power = (samples) => samples.reduce((s, x) => s + x * x, 0);
  const wind = noise.slice(0, offset + reference.length);
  const gain =
    Math.sqrt(power(reference) / power(wind.subarray(offset))) *
    10 ** (-snr / 20);
  const mixture = wind.map((v, i) => gain * v + (reference[i - offset] ?? 0));
  if (
    mixture.some((sample) => !Number.isFinite(sample) || Math.abs(sample) >= 1)
  ) {
    throw new Error('Invalid or clipped wind mixture');
  }
  return mixture;
}

export function report(audio) {
  const { samples, sampleRate } = audio;
  const signal = resample(samples, sampleRate, 16000);
  const pitches = pitchTrack(signal, 16000);
  const hz = pitches.filter((x) => x > 0).sort();
  const band = [0, 250, 500, 1000, 2000, 4000, 8000];
  const energy = band.slice(1).map(() => 0);
  for (const frame of powerFrames(signal, 16000)) {
    for (let j = 0; j < frame.length - 1; j++) {
      const b = band.findIndex((x) => x > (j * 8000) / (frame.length - 1)) - 1;
      energy[b] += frame[j];
    }
  }
  const total = energy.reduce((sum, v) => sum + v, 0);
  return {
    pitchPercentiles: [0.05, 0.5, 0.95].map(
      (q) => hz[Math.floor(q * hz.length)]
    ),
    voiced: hz.length / pitches.length,
    bandDb: energy.map((v) => 10 * Math.log10(v / total)),
  };
}

// Strict sample comparison, aligned at time zero, zero-pad the shorter
// recording. Neither gain correction nor time warping is applied here.
export function relativeError(reference, test) {
  const rate = Math.min(16000, reference.sampleRate, test.sampleRate);
  const a = resample(reference.samples, reference.sampleRate, rate);
  const b = resample(test.samples, test.sampleRate, rate);
  let power = 0,
    error = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    power += (a[i] ?? 0) ** 2;
    error += ((a[i] ?? 0) - (b[i] ?? 0)) ** 2;
  }
  return Math.sqrt(error / power);
}
