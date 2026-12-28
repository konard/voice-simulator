// Recording-guided, multi-pulse excitation of a time-varying acoustic
// lattice at 16 kHz. Keep the score private. Pulse positions and amplitudes
// are specific to a performance, even without its reflection coefficients.
import { lpcAutocorrelation } from '../../src/recognition/lpc.js';
import { hann } from '../../src/recognition/inverse-dsp.js';
import {
  validateRate,
  validateSamples,
} from '../../src/recognition/recognizer.js';
import { resample } from '../../src/audio/resample.js';

const rate = 16000;
const order = 15;
const hop = 160;
const tilt = 0.95;
const width = order + 2; // current output, 15 delays and the source pole
const group = 6;
const stride = width + 2 * group; // includes pivoting inside adjacent groups

function estimate(samples, straight) {
  const window = hann(480);
  const a = new Float64Array(order);
  const k = new Float64Array(order);
  const rows = [];
  for (let t = 0; t < samples.length + hop; t += hop) {
    if (!straight) {
      const frame = window.map((weight, j) => {
        const i = t + j - window.length / 2;
        return weight * ((samples[i] ?? 0) - tilt * (samples[i - 1] ?? 0));
      });
      lpcAutocorrelation(frame, order, a, k);
    }
    rows.push(Array.from(k, (x) => Math.max(-0.98, Math.min(0.98, x))));
  }
  return rows;
}

function interpolate(rows, i, k) {
  const t = Math.floor(i / hop);
  const f = (i % hop) / hop;
  for (let m = 0; m < order; m++) {
    k[m] = rows[t][m] + f * (rows[t + 1][m] - rows[t][m]);
  }
}

// Step from the source to the lips. Each junction scatters the forward
// wave and the returning wave from the previous step. Descending indices
// preserve those old values until consumed. There is no output filter.
export function renderTube({ length, rows, pulses }) {
  const samples = new Float32Array(length);
  const back = new Float64Array(order);
  const k = new Float64Array(order);
  let source = 0;
  let next = 0;
  for (let i = 0; i < length; i++) {
    interpolate(rows, i, k);
    source *= tilt;
    if (pulses[next] === i) {
      source += pulses[next + 1];
      next += 2;
    }
    let wave = source;
    for (let m = order - 1; m >= 0; m--) {
      wave -= k[m] * back[m];
      if (m + 1 < order) {
        back[m + 1] = back[m] + k[m] * wave;
      }
    }
    samples[i] = back[0] = wave;
  }
  return { samples, sampleRate: rate };
}

// Construct the banded inverse A of the renderer. Row i maps the current
// and previous outputs to the driving pulse at i. Propagating the coefficients
// tracks the variation of each reflection during the wave's transit.
function inverse(rows, length) {
  const back = Array.from({ length: order }, () => new Float64Array(width));
  const k = new Float64Array(order);
  const previous = new Float64Array(width);
  const a = new Float64Array(length * width);
  for (let i = 0; i < length; i++) {
    interpolate(rows, i, k);
    const base = i * width;
    a[base] = 1;
    for (let m = 0; m < order; m++) {
      const b = back[m];
      for (let lag = 0; lag < width; lag++) {
        const wave = a[base + lag];
        a[base + lag] += k[m] * b[lag];
        b[lag] += k[m] * wave;
      }
    }
    // The returning waves each advance one stage and one sample.
    const lip = back.pop();
    for (const b of back) {
      b.copyWithin(1, 0, width - 1);
      b[0] = 0;
    }
    lip.fill(0);
    lip[1] = 1;
    back.unshift(lip);
    for (let j = width - 1; j > 0; j--) {
      previous[j] = a[base + j];
      a[base + j] -= tilt * previous[j - 1];
    }
    previous[0] = 1;
  }
  return a;
}

function excitation(a, x, i) {
  let value = 0;
  for (let j = 0; j < width && j <= i; j++) {
    value += a[i * width + j] * x[i - j];
  }
  return value;
}

function inner(a, i, j) {
  let value = 0;
  const start = Math.max(0, Math.max(i, j) + 1 - width);
  for (let t = start; t <= Math.min(i, j); t++) {
    value += a[i * width + i - t] * a[j * width + j - t];
  }
  return value;
}

// Dropping a pulse imposes a linear constraint on the output. For the
// dropped rows C of A the nearest feasible output is x - C' (CC')^-1 Cx.
// Extend the Cholesky factor of CC' one row at a time. The new entry of
// L^-1 Cx gives the incremental error of this candidate omission.
function candidate(state, i, row, first) {
  const { a, x, index, factor, cost, trial } = state;
  let value = excitation(a, x, i);
  let diagonal = inner(a, i, i);
  for (let j = first; j < row; j++) {
    if (index[j] < 0) {
      trial[row - j] = 0;
      continue;
    }
    let dot = inner(a, i, index[j]);
    for (let l = first; l < j; l++) {
      dot -= trial[row - l] * factor[j * stride + j - l];
    }
    const entry = dot / factor[j * stride];
    trial[row - j] = entry;
    diagonal -= entry * entry;
    value -= entry * cost[j];
  }
  if (!(diagonal > 0)) {
    throw new Error('Singular tube constraints');
  }
  trial[0] = Math.sqrt(diagonal);
  return value / trial[0];
}

function project(a, x, limit) {
  const n = x.length;
  const threshold = 0.016 * Math.sqrt(x.reduce((s, v) => s + v * v, 0) / n);
  const index = new Int32Array(n).fill(-1);
  const keep = new Uint8Array(n).fill(1);
  const factor = new Float64Array(n * stride);
  const cost = new Float64Array(n);
  const trial = new Float64Array(stride);
  const state = { a, x, index, factor, cost, trial };

  // Pick the least costly omissions first. Allow at most four or five pulses in
  // each six samples, then drop more when the added error is small.
  for (let start = 0; start < n; start += group) {
    const end = Math.min(start + group, n);
    const first = Math.max(0, start - width - group);
    for (let row = start; row < end; row++) {
      let best = Infinity;
      for (let i = start; i < end; i++) {
        if (keep[i]) {
          const value = candidate(state, i, row, first);
          if (Math.abs(value) < best) {
            best = Math.abs(value);
            index[row] = i;
            cost[row] = value;
            factor.set(trial.subarray(0, row - first + 1), row * stride);
          }
        }
      }
      if (best > threshold && end - row <= limit) {
        index[row] = -1;
        break;
      }
      keep[index[row]] = 0;
    }
  }

  const output = projectOutput(state);
  const pulses = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) {
      pulses.push(i, excitation(a, output, i));
    }
  }
  return pulses;
}

// Back substitution through L' and projection onto the constraints.
function projectOutput({ a, x, index, factor, cost }) {
  const output = Float64Array.from(x);
  for (let row = x.length - 1; row >= 0; row--) {
    const i = index[row];
    if (i < 0) {
      continue;
    }
    const weight = cost[row] / factor[row * stride];
    for (let l = 1; l < stride && l <= row; l++) {
      cost[row - l] -= weight * factor[row * stride + l];
    }
    for (let l = 0; l < width && l <= i; l++) {
      output[i - l] -= weight * a[i * width + l];
    }
  }
  return output;
}

export function fitTube(
  { samples, sampleRate },
  { straight = false, limit = 4 } = {}
) {
  validateRate(sampleRate);
  if (![4, 5].includes(limit)) {
    throw new RangeError('Use a limit of four or five pulses per six samples');
  }
  if (
    samples.length / sampleRate > 12 ||
    Math.round((samples.length * rate) / sampleRate) < 1
  ) {
    throw new RangeError('Supply a nonempty speech clip of at most 12 seconds');
  }
  validateSamples(samples);
  const x = resample(samples, sampleRate, rate);
  const rows = estimate(x, straight);
  const pulses = project(inverse(rows, x.length), x, limit);
  return { length: x.length, rows, pulses };
}
