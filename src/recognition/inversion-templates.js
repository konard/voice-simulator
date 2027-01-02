/** Match acoustic observations against rendered codebook seeds. Unlicense. */
import { renderPlan } from '../acoustics/voice.js';
import { CODEBOOK_CHANNELS, steadyPlan } from './codebook-features.js';
import { analyzeFrames, FRONTEND_DEFAULTS } from './frontend.js';

// Keep only the two most recent analyses per table (e.g. wide and narrow
// band). A new table, changed voice or different analysis invalidates reuse.
const banks = new WeakMap();

function renderSeed(book, row, head, settings) {
  const state = {};
  CODEBOOK_CHANNELS.forEach(({ name, min, max }, c) => {
    const byte = book.articulation[row * CODEBOOK_CHANNELS.length + c];
    state[name] = min + (byte / 255) * (max - min);
  });
  const plan = steadyPlan(state, 0.06);
  plan.head = head;
  // As in articulationPlan, derive these movements from the recovered tract.
  delete plan.channels.jaw;
  delete plan.channels.lipProtrusion;
  plan.channels.f0.fill(head.pitch);
  const samples = renderPlan(plan, {
    engine: 'js',
    solver: 'waveguide',
    seed: 1,
    sampleRate: settings.rate,
  });
  const { mel, melBands } = analyzeFrames(samples, settings.rate, settings);
  // Five windows centred 25 to 45 ms into the sustained sound.
  return mel.slice(5 * melBands, 10 * melBands);
}

function templates(book, head, frames) {
  const { rate, window, melBands } = frames;
  // Pre-emphasis changes spectral tilt even after removing recording gain.
  const preEmphasis = frames.preEmphasis ?? FRONTEND_DEFAULTS.preEmphasis;
  const settings = { rate, window, melBands, preEmphasis };
  const key = JSON.stringify([head, settings]);
  const cache = banks.get(book.articulation) ?? new Map();
  const saved = cache.get(key);
  if (saved) {
    cache.delete(key);
    cache.set(key, saved);
    return saved;
  }
  const { neutral, vowel, nasalVowel, consonant } = book.stats.rows;
  const rows = Array.from(
    { length: neutral + vowel + nasalVowel + consonant },
    (_, i) => renderSeed(book, i, head, settings)
  );
  if (cache.size === 2) {
    cache.delete(cache.keys().next().value);
  }
  cache.set(key, rows);
  banks.set(book.articulation, cache);
  return rows;
}

// Project away the constant difference in log power (recording gain).
function distance(reference, observed, offset, width, bands) {
  let best = Infinity;
  for (let start = 0; start < reference.length; start += width) {
    let sum = 0;
    let total = 0;
    for (let j = 0; j < bands; j++) {
      const delta = reference[start + j] - observed[offset + j];
      total += delta;
      sum += delta * delta;
    }
    best = Math.min(best, Math.max(0, sum - (total * total) / bands));
  }
  return best;
}

export function createSeedMatcher(book, head, frames) {
  let rows;
  const scores = [];
  const { rate, melBands, mel } = frames;
  // Cover approximately the first 4 kHz on the mel scale at any input rate.
  // The same lower resonances remain observable in narrow-band speech.
  const bands = Math.round(
    (melBands * Math.log1p(Math.min(4000, rate / 2) / 700)) /
      Math.log1p(rate / 1400)
  );
  if (
    !book.stats.rows.vowel ||
    !mel ||
    bands < 2 ||
    frames.window > 0.03 ||
    frames.window < 0.005 ||
    rate > 16000
  ) {
    return null;
  }
  return (t, target) => {
    rows ??= templates(book, head, frames);
    for (let row = 0; row < rows.length; row++) {
      scores[row] ??= {};
      scores[row].index = row;
      scores[row].cost = distance(
        rows[row],
        mel,
        t * melBands,
        melBands,
        bands
      );
    }
    scores.sort((a, b) => a.cost - b.cost || a.index - b.index);
    target.index.fill(-1);
    for (let j = 0; j < Math.min(scores.length, target.index.length); j++) {
      target.index[j] = scores[j].index;
      target.cost[j] = scores[j].cost;
    }
  };
}
