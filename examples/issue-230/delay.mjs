// Offline arrival-time experiment for a 16 kHz word. Each adjustment
// changes only the sample times of the simulated sound. A 4 ms bound
// covers about one period at 250 Hz. Each knot spans 10 ms.
import { refine } from './refine.mjs';

const hop = 160;
const radius = 64;

function sample(source, i, delay, step) {
  const pos = i - delay - ((i % hop) * step) / hop;
  const left = Math.floor(pos);
  const a = source[left] ?? 0;
  const b = source[left + 1] ?? 0;
  return a + (b - a) * (pos - left);
}

// Dynamic programming with exactly the same linear interpolation in
// fitting and replay. Retain one minimum accumulated cost per end delay.
function fit(target, source, slew) {
  const width = 2 * radius + 1;
  let costs = new Float64Array(width);
  const path = [];
  for (let start = 0; start < target.length; start += hop) {
    const links = new Uint8Array(width);
    const next = new Float64Array(width).fill(Infinity);
    const stop = Math.min(target.length, start + hop);
    for (let j = 0; j < width; j++) {
      for (
        let k = Math.max(0, j - slew);
        k <= Math.min(width - 1, j + slew);
        k++
      ) {
        let loss = costs[j];
        for (let i = start; i < stop; i++) {
          loss += (target[i] - sample(source, i, j - radius, k - j)) ** 2;
        }
        if (loss < next[k] || (loss === next[k] && j === k)) {
          next[k] = loss;
          links[k] = j;
        }
      }
    }
    costs = next;
    path.push(links);
  }
  // Prefer no delay if the signals are silent or already identical.
  const loss = Math.min(...costs);
  let best = costs[radius] === loss ? radius : costs.indexOf(loss);
  const delays = [best - radius];
  for (const links of path.reverse()) {
    best = links[best];
    delays.push(best - radius);
  }
  return delays.reverse();
}

function replay(source, delays) {
  return Float32Array.from(source, (_, i) => {
    const frame = Math.floor(i / hop);
    return sample(source, i, delays[frame], delays[frame + 1] - delays[frame]);
  });
}

function checkWord(reference, draft, slew) {
  const { samples, sampleRate } = draft;
  if (
    sampleRate !== 16000 ||
    reference.sampleRate !== sampleRate ||
    !samples.length ||
    samples.length > 8000 ||
    samples.length !== reference.samples.length ||
    ![0, 2, 8].includes(slew) ||
    !reference.samples.every(Number.isFinite) ||
    !samples.every(Number.isFinite)
  ) {
    throw new RangeError(
      'Expected equal 16 kHz words up to 500 ms and a delay step of 0, 2 or 8 samples'
    );
  }
}

export function correctDelay(reference, draft, slew = 8) {
  checkWord(reference, draft, slew);
  const { samples, sampleRate } = draft;
  const delays = fit(reference.samples, samples, slew);
  return { sampleRate, samples: replay(samples, delays), delays };
}

// Keep 64 gain-fitting rounds. Adjust the clock in between groups of
// passes, limiting the first change to 5% and later updates to 1.25%
// each. The delays compose, so these are per-update bounds.
export function matchWord(reference, draft, stride = 8) {
  if (![4, 8, 16].includes(stride)) {
    throw new RangeError('Expected groups of 4, 8 or 16 passes');
  }
  checkWord(reference, draft, 8);
  let audio = draft;
  const clocks = [];
  for (let i = 0; i < 64; i += stride) {
    if (i > 0) {
      audio = correctDelay(reference, audio, i === stride ? 8 : 2);
      clocks.push(audio.delays);
    }
    for (const step of refine(reference, audio, stride)) {
      audio = step.audio;
    }
  }
  return { ...audio, clocks };
}
