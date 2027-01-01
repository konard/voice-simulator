/** Unlicense. Simulator-calibrated joint mel and articulator centroids. */
import male16 from './data/tract-male16000.js';
import male8 from './data/tract-male8000.js';
import female16 from './data/tract-female16000.js';
import female8 from './data/tract-female8000.js';
const compiled = new Map();
function unpack(source) {
  const symbols = Object.keys(source);
  const phases = [],
    values = [];
  for (const symbol of symbols) {
    const [a, b, c, text] = source[symbol];
    const bytes = globalThis.atob(text);
    for (let i = 0; i < a + b + c; i++) {
      phases.push(
        3 * symbols.indexOf(symbol) + (i < a ? 0 : i < a + b ? 1 : 2)
      );
      for (let j = 0; j < 31; j++) {
        const code = bytes.charCodeAt(i * 31 + j);
        values.push(j < 24 ? (code - 128) / 10 : code / 255);
      }
    }
  }
  return {
    symbols,
    phases: Int32Array.from(phases),
    values: Float32Array.from(values),
  };
}
export function tractModel(frames, head) {
  if (
    frames.melBands !== 24 ||
    frames.hop !== 0.005 ||
    ![8000, 16000].includes(frames.rate)
  ) {
    return null;
  }
  const high = head.pitch > 165;
  const source =
    frames.rate === 8000 ? (high ? female8 : male8) : high ? female16 : male16;
  if (!compiled.has(source)) {
    compiled.set(source, unpack(source));
  }
  return compiled.get(source);
}
function feature(frames, t, out) {
  let mean = 0;
  const start = Math.max(0, t - 2),
    last = Math.min(frames.count - 1, t + 2);
  for (let j = 0; j < 24; j++) {
    let sum = 0;
    for (let k = start; k <= last; k++) {
      sum += frames.mel[k * 24 + j];
    }
    out[j] = sum / (last - start + 1);
    mean += out[j];
  }
  for (let j = 0; j < 24; j++) {
    out[j] -= (0.7 * mean) / 24;
  }
}
export function createObserver(frames, model) {
  const { values, phases, symbols } = model;
  const x = new Float32Array(24),
    dist = new Float32Array(phases.length);
  const scores = new Float32Array(3 * symbols.length);
  const state = new Float32Array(7);
  return (t) => {
    feature(frames, t, x);
    scores.fill(Infinity);
    let best = Infinity;
    for (let i = 0, p = 0; i < phases.length; i++, p += 31) {
      let d = 0;
      for (let j = 0; j < 24; j++) {
        d += (x[j] - values[p + j]) ** 2;
      }
      dist[i] = d;
      const idx = phases[i];
      if (d < scores[idx]) {
        scores[idx] = d;
      }
      if (d < best) {
        best = d;
      }
    }
    state.fill(0);
    let total = 0;
    for (let i = 0; i < dist.length; i++) {
      const delta = dist[i] - best;
      if (delta > 40) {
        continue;
      }
      const w = Math.exp(-delta / 4);
      total += w;
      for (let j = 0; j < 7; j++) {
        state[j] += w * values[31 * i + 24 + j];
      }
    }
    for (let j = 0; j < 7; j++) {
      state[j] /= total;
    }
    return { scores, state, best };
  };
}

// Share the acoustic likelihoods of committed observations with the
// segmental decoder. Recompute the trailing context as samples arrive.
const cache = new WeakMap();
export function observations(frames, head) {
  const model = tractModel(frames, head);
  if (!model) {
    return null;
  }
  let memo = cache.get(frames);
  if (
    !memo ||
    memo.model !== model ||
    memo.start !== frames.startTime ||
    memo.count > frames.count
  ) {
    const rows = [];
    const observe = createObserver(frames, model);
    memo = {
      model,
      start: frames.startTime,
      get(t) {
        if (rows[t]) {
          return rows[t];
        }
        const { scores, state, best } = observe(t);
        const row = { scores: scores.slice(), state: state.slice(), best };
        if (t + 2 < frames.count) {
          rows[t] = row;
        }
        return row;
      },
    };
    cache.set(frames, memo);
  }
  memo.count = frames.count;
  return memo;
}

export function calibratedQuery(frames, head, book) {
  if (!book.size || book.size <= 256) {
    return null;
  }
  const obs = observations(frames, head);
  if (!obs) {
    return null;
  }
  const table = book.articulation;
  const avg = new Float64Array(7);
  return (t, { index, cost }) => {
    const current = obs.get(t);
    if (current.best > 110) {
      return false;
    }
    avg.fill(0);
    const start = Math.max(0, t - 6),
      last = Math.min(frames.count - 1, t + 6);
    for (let r = start; r <= last; r++) {
      const { state } = obs.get(r);
      for (let c = 0; c < 7; c++) {
        avg[c] += state[c] / (last - start + 1);
      }
    }
    const [height, backness, rounding, lip, tongue, place, velum] = avg;
    const closed = lip + tongue > 0.55;
    const labial = closed && lip > tongue * 0.8;
    const lipTarget = labial ? 1 : lip;
    const tongueTarget = labial ? 0 : tongue;
    const k = index.length;
    cost.fill(Infinity);
    const size = Math.min(book.size, 6000);
    for (let i = 0, p = 0; i < size; i++, p += 12) {
      const d =
        450 *
          ((height - table[p] / 255) ** 2 +
            (backness - table[p + 1] / 255) ** 2) +
        60 * (rounding - table[p + 2] / 255) ** 2 +
        90 * (lipTarget - table[p + 5] / 255) ** 2 +
        55 * (tongueTarget - table[p + 7] / 255) ** 2 +
        20 * tongueTarget * (place - table[p + 9] / 255) ** 2 +
        30 * (velum - table[p + 11] / 255) ** 2 +
        15 * (table[p + 3] / 255) ** 2;
      if (d >= cost[k - 1]) {
        continue;
      }
      let j = k - 1;
      while (j && cost[j - 1] > d) {
        cost[j] = cost[j - 1];
        index[j] = index[j - 1];
        j--;
      }
      cost[j] = d;
      index[j] = i;
    }
    return true;
  };
}
