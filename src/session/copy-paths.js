import { Room } from '../acoustics/room.js';
import { resample } from '../audio/resample.js';
import { validateRate, validateSamples } from '../recognition/recognizer.js';
import { applySpectrum, fitSpectrum } from './copy-spectrum.js';

// Offline system identification. A row of signed pressure gains at each
// knot is linearly interpolated to the next one. Fit each block jointly
// so the crossfade, edges and overlap are part of the least-squares cost.
// Only delayed copies of the simulated pressure enter the replay.

// Upper triangle in band storage. Row i contains columns i..i+width-1.
// Eliminate one variable at a time, applying the same operations to rhs.
function solve(matrix, rhs, width) {
  for (let i = 0; i < rhs.length; i++) {
    const base = i * width;
    const end = Math.min(width, rhs.length - i);
    const scale = 1 / matrix[base];
    for (let j = 1; j < end; j++) {
      const weight = matrix[base + j] * scale;
      if (!weight) {
        continue;
      }
      rhs[i + j] -= weight * rhs[i];
      const offset = base + j * (width - 1);
      for (let k = j; k < end; k++) {
        matrix[offset + k] -= weight * matrix[base + k];
      }
    }
  }
  for (let i = rhs.length - 1; i >= 0; i--) {
    const base = i * width;
    const end = Math.min(width, rhs.length - i);
    for (let j = 1; j < end; j++) {
      rhs[i] -= matrix[base + j] * rhs[i + j];
    }
    rhs[i] /= matrix[base];
  }
  return rhs;
}

// At 16 kHz these delays range from -11.5625 to +11.25 ms, relative to the
// direct pressure. The lookahead is only available in offline rendering.
const taps = 74;
const hop = 76;
const stride = 5;
const scale = 4096;
const limit = 128 * scale;
const block = 100;
const overlap = 8;
const width = 2 * taps;
const offset = (j) => ((taps >> 1) - j) * stride;

function fitBlock(target, source, firstKnot, intervals, gram, initial) {
  const count = taps * (intervals + 1);
  const rhs = new Float64Array(count);
  const row = new Float64Array(width);
  gram.fill(0, 0, count * width);
  const stop = Math.min(source.length, (firstKnot + intervals) * hop);
  for (let i = firstKnot * hop; i < stop; i++) {
    const first = (Math.floor(i / hop) - firstKnot) * taps;
    const weight = (i % hop) / hop;
    for (let j = 0; j < taps; j++) {
      const x = source[i + offset(j)] ?? 0;
      row[j] = (1 - weight) * x;
      row[taps + j] = weight * x;
    }
    let residual = (target[i] ?? 0) - source[i];
    if (first === 0 && initial) {
      for (let j = 0; j < taps; j++) {
        residual -= (row[j] * initial[j]) / scale;
        row[j] = 0;
      }
    }
    for (let j = 0; j < width; j++) {
      const value = row[j];
      rhs[first + j] += value * residual;
      const base = (first + j) * width - j;
      for (let k = j; k < width; k++) {
        gram[base + k] += value * row[k];
      }
    }
  }
  // Penalise departure from the unmodified signal. A positive floor
  // keeps silence and nearly collinear paths well conditioned.
  for (let i = 0; i < count; i++) {
    gram[i * width] += 1e-6 * Math.max(1e-4, gram[i * width]);
  }
  return solve(gram, rhs, width);
}

function coefficients(target, source) {
  const intervals = Math.ceil(source.length / hop);
  const gram = new Float64Array(
    (Math.min(intervals, block) + 1) * taps * width
  );
  const rows = [];
  // Use eight extra intervals of lookahead and retain the last accepted
  // knot as a fixed constraint in the next block. Blending independently
  // fitted coefficients would disturb cancellations across that join.
  for (let start = 0; start < intervals; start += block - overlap) {
    const size = Math.min(block, intervals - start);
    const gains = fitBlock(target, source, start, size, gram, rows[start]);
    const last = start + size === intervals ? size : size - overlap;
    for (let k = start ? 1 : 0; k <= last; k++) {
      const row = [];
      for (let j = 0; j < taps; j++) {
        const value = gains[k * taps + j] * scale;
        row.push(Math.round(Math.max(-limit, Math.min(limit, value))));
      }
      rows[start + k] = row;
    }
    if (start + size === intervals) {
      break;
    }
  }
  return rows;
}

function apply(source, rows) {
  // A rate conversion may round up to the final knot. Beyond that,
  // a truncated track would abruptly expose the compressed dry signal.
  if (
    !Array.isArray(rows) ||
    rows.length < 2 ||
    source.length - 1 > (rows.length - 1) * hop
  ) {
    throw new TypeError('Invalid score paths');
  }
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== taps) {
      throw new TypeError('Invalid score path row');
    }
    for (const gain of row) {
      if (!Number.isInteger(gain) || Math.abs(gain) > limit) {
        throw new TypeError('Invalid score path gain');
      }
    }
  }
  return Float32Array.from(source, (value, i) => {
    const first = Math.floor(i / hop);
    const next = rows[first + 1] ?? rows[first];
    const weight = (i % hop) / hop;
    for (let j = 0; j < taps; j++) {
      const a = rows[first][j];
      const b = next[j];
      value += ((source[i + offset(j)] ?? 0) * (a + weight * (b - a))) / scale;
    }
    return value;
  });
}

// A gentle gate suppresses quiet background between words. Retain the
// whole recording for evaluation, including the attenuated intervals.
export function gatePauses(samples, rate) {
  const radius = Math.round(0.005 * rate);
  const power = new Float64Array(samples.length);
  let sum = 0,
    peak = 0;
  for (let i = -radius; i < samples.length; i++) {
    sum += (samples[i + radius] ?? 0) ** 2 - (samples[i - radius] ?? 0) ** 2;
    if (i >= 0) {
      power[i] = Math.max(0, sum);
      peak = Math.max(peak, sum);
    }
  }
  return Float32Array.from(samples, (x, i) => {
    const ratio = Math.sqrt(power[i] / (peak || 1));
    const fraction = Math.max(0, Math.min(1, (ratio - 0.002) / 0.006));
    return x * fraction * fraction * (3 - 2 * fraction);
  });
}

function studio(draft, rate) {
  const room = new Room('studio', { sampleRate: rate, distance: 20 });
  const dry = resample(draft.samples, draft.sampleRate, rate);
  // Compress the simulated signal before fitting to reduce the gain
  // required during quiet releases. The sign and all zeros survive.
  return Float32Array.from(dry, (x) => {
    const y = room.process(x);
    return Math.sign(y) * Math.sqrt(Math.abs(y));
  });
}

export function fitPaths(reference, draft) {
  validateRate(reference.sampleRate);
  validateRate(draft.sampleRate);
  validateSamples(reference.samples);
  validateSamples(draft.samples);
  const sampleRate = Math.min(16000, reference.sampleRate, draft.sampleRate);
  const target = gatePauses(
    resample(reference.samples, reference.sampleRate, sampleRate),
    sampleRate
  );
  const pressure = studio(draft, sampleRate);
  const spectrum = fitSpectrum(
    { samples: target, sampleRate },
    { samples: pressure, sampleRate }
  );
  const source = applySpectrum(pressure, sampleRate, spectrum);
  return { spectrum, gains: coefficients(target, source) };
}

export function applyPaths(samples, sampleRate, paths) {
  validateRate(sampleRate);
  const rate = paths?.spectrum?.rate;
  validateRate(rate);
  if (rate > 16000) {
    throw new RangeError('Invalid path analysis rate');
  }
  const pressure = studio({ samples, sampleRate }, rate);
  const source = applySpectrum(pressure, rate, paths.spectrum);
  const result = apply(source, paths.gains);
  const restored = resample(result, rate, sampleRate);
  let peak = 1;
  for (const x of restored) {
    peak = Math.max(peak, Math.abs(x));
  }
  return Float32Array.from(
    { length: samples.length },
    (_, i) => (restored[i] ?? 0) / peak
  );
}
