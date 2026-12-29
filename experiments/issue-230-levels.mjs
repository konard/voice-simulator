import {
  analyzeLegacyVoice,
  percentile,
  voiceAnalysisInput,
} from '../src/analysis/voice-features.js';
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

// Pitch change over four nominal 10 ms hops. Only use pairs where both
// endpoints are voiced. This measures movement without any time alignment.
export function dynamics({ samples, sampleRate }, trace = false) {
  const signal = resample(samples, sampleRate, 16000);
  const { hnr, h1h2 } = analyzeLegacyVoice(signal, 16000);
  const track = pitchTrack(signal, 16000);
  const analysis = voiceAnalysisInput(signal, 16000);
  const hop = Math.round(0.01 * analysis.sampleRate);
  const window = Math.round(0.04 * analysis.sampleRate);
  const voiced = [];
  const moving = [];
  for (let i = 0; i < track.length; i++) {
    if (track[i] > 0 || trace) {
      const s = analysis.samples.subarray(i * hop, i * hop + window);
      const db =
        10 * Math.log10(1e-12 + s.reduce((sum, x) => sum + x * x, 0) / window);
      if (trace && i % 5 === 0) {
        console.error(
          ((i * hop) / analysis.sampleRate).toFixed(3),
          Math.round(track[i]),
          db.toFixed(1)
        );
      }
      if (track[i] > 0) {
        voiced.push(db);
      }
    }
    if (i >= 4 && track[i] > 0 && track[i - 4] > 0) {
      moving.push(1200 * Math.abs(Math.log2(track[i] / track[i - 4])));
    }
  }
  return {
    hnr,
    h1h2,
    range: percentile(voiced, 0.95) - percentile(voiced, 0.05),
    speed: percentile(moving, 0.5),
    high: percentile(moving, 0.9),
    level: percentile(voiced, 0.95),
  };
}
