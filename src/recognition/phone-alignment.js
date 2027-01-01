/** Semi-Markov alignment of the simulated phone spectra. Unlicense. */
import { createSpanScorer } from './decode-spans.js';
import durations from './data/phone-durations.js';
import { observations } from './tract-observations.js';
// Durations are measured in 5 ms frames. Smooth the discrete empirical
// counts with a one-frame kernel so unseen intermediate lengths are legal.
const languages = Object.keys(durations);
function timing(hist) {
  const counts = Object.entries(hist).map(([d, n]) => [Number(d), n]);
  const total = counts.reduce((s, [, n]) => s + n, 0);
  const out = [];
  const first = Math.max(3, counts[0][0] - 2),
    end = Math.min(80, counts.at(-1)[0] + 3);
  for (let i = first; i <= end; i++) {
    let prob = 0;
    for (const [d, n] of counts) {
      prob += n * Math.exp(-0.45 * (d - i) ** 2);
    }
    out.push({ d: i, c: -Math.log((prob + 0.00001) / (total + 0.00001)) });
  }
  return out;
}
const timings = {};
for (const lang of languages) {
  timings[lang] = Object.entries(durations[lang])
    .filter(([s]) => s !== ' ' && s !== '_')
    .map(([s, h]) => ({ s, lengths: timing(h) }));
}
// Prefix sums for onset, steady part and offset. Cap the loss for a
// missing phase and downweight frames far from every centroid.
function costs(obs, frames, from, n) {
  const { symbols } = obs.model;
  let error = 0,
    speech = 0;
  const rows = symbols.map(() => new Float64Array((n + 1) * 3));
  for (let t = 0; t < n; t++) {
    const { scores, best } = obs.get(t + from);
    if (frames.speech[t + from]) {
      error += best;
      speech++;
    }
    const silent = frames.energy[t + from] <= -95 && (t < 4 || n - t <= 4);
    for (let i = 0; i < symbols.length; i++) {
      const row = rows[i],
        j = t * 3;
      const m = Math.min(scores[3 * i], scores[3 * i + 1], scores[3 * i + 2]);
      for (let p = 0; p < 3; p++) {
        const d = symbols[i] === '_' ? m : Math.min(m + 12, scores[3 * i + p]);
        row[j + 3 + p] =
          row[j + p] +
          (silent
            ? symbols[i] === '_'
              ? 0
              : 10
            : Math.min(10, (d - best) / (5 + best * 0.25)));
      }
    }
  }
  // The inversion cutoff is for a single frame. Sustained mismatch
  // also makes the simulator's duration priors unreliable. Allow twice
  // the rounded-up maximum *mean* speech distance on the tuning set
  // (10.13 across both rates, experiments/issue-232-alignment.mjs).
  if (!speech || error / speech > 22) {
    return null;
  }
  return Object.fromEntries(symbols.map((s, i) => [s, rows[i]]));
}
function score(row, t, d) {
  const i = t * 3,
    j = i + 3 * Math.round(d / 3),
    k = i + 3 * Math.round((2 * d) / 3),
    end = i + 3 * d;
  return row[j] - row[i] + row[k + 1] - row[j + 1] + row[end + 2] - row[k + 2];
}
function sequence(rows, n, lang) {
  const best = new Float64Array(n + 1).fill(Infinity);
  const back = [];
  best[0] = 0;
  const models = timings[lang];
  for (let t = 0; t < n; t++) {
    const base = best[t];
    if (base === Infinity) {
      continue;
    }
    for (const { s, lengths } of models) {
      const row = rows[s];
      if (!row) {
        continue;
      }
      for (const { d, c } of lengths) {
        if (t + d > n) {
          break;
        }
        const value = base + score(row, t, d) + c * 1.5 + 4;
        if (value < best[t + d]) {
          best[t + d] = value;
          back[t + d] = { from: t, s };
        }
      }
    }
    const quiet = rows._;
    const value = base + score(quiet, t, 1) + 0.12;
    if (value < best[t + 1]) {
      best[t + 1] = value;
      back[t + 1] = { from: t, s: '_' };
    }
  }
  const path = [];
  for (let end = n; end > 0; ) {
    const { from, s } = back[end];
    if (s === '_' && path.at(-1)?.s === s) {
      path.at(-1).from = from;
    } else {
      path.push({ s, from, end });
    }
    end = from;
  }
  return { lang, score: best[n], path: path.reverse() };
}
function align(obs, frames, language, from, n) {
  const rows = costs(obs, frames, from, n);
  if (!rows) {
    return null;
  }
  const result = (language ? [language] : languages)
    .map((lang) => sequence(rows, n, lang))
    .sort((a, b) => a.score - b.score)[0];
  return { ...result, rows };
}
function span({ s, from, end }, index, context) {
  const { rows, models, templates, times, scorer, language } = context;
  const to = index + 1;
  if (s === '_') {
    return { to, pause: true };
  }
  // Preserve the planner's length classification and score units missing
  // from the selected duration model with the articulatory templates.
  const { terms, long } = scorer(times[index], times[to], templates);
  for (const [i, { ipa: sym }] of templates.entries()) {
    // The Hindi lexicon distinguishes its long vowels by quality and
    // Russian щ is inherently long, even in a shortened phrase.
    if (language.long.has(sym)) {
      long[i] = 1;
    }
    const model = models.find((m) => m.s === sym);
    if (!model || !rows[sym]) {
      // Uniform prior over the inventory for an unobserved unit.
      terms[i * 3] += Math.log(templates.length);
      continue;
    }
    const d = end - from,
      entry = model.lengths[d - model.lengths[0].d];
    const c = entry ? entry.c : 14;
    // Five overlapping frames contribute to each smoothed observation.
    terms[i * 3] = score(rows[sym], from, d) / 5;
    terms[i * 3 + 1] = c;
    terms[i * 3 + 2] = 0;
  }
  return { to, terms, long };
}

// Hiatus can hide a short voiced aspiration in the preceding vowel.
// Offer a separate onset to the search when the vowel has enough time
// for both its normal duration and a typical (65 ms) aspiration.
const longVowels = new Set(['a', 'e', 'i', 'o', 'u', 'ɛ', 'ɔ']);
function hasOnset(prev, p) {
  const length = prev.end - prev.from;
  return (
    (prev.s === 'ə' && p.s === 'ə' && length > 20) ||
    (longVowels.has(prev.s) && length >= 38 && longVowels.has(p.s))
  );
}

function boundaries(raw, lang, symbols) {
  const path = [];
  for (const p of raw) {
    const prev = path.at(-1);
    const length = p.end - p.from;
    const release =
      p.s === '_' ? length <= 2 : length < 6 && !symbols.includes(p.s);
    const repeated = lang === 'zh' && p.s !== '_' && prev?.s === p.s;
    if (prev && (release || repeated)) {
      prev.end = p.end;
      continue;
    }
    if (lang === 'hi' && prev && hasOnset(prev, p)) {
      prev.end -= 13;
      path.push({ s: 'ɦ', from: prev.end, end: p.from });
    }
    path.push(p);
  }
  return path;
}

export function alignPhones(
  { frames, voice, tracks },
  language,
  bounds,
  cache,
  templates
) {
  const code = language.language;
  if (code && !languages.includes(code)) {
    return null;
  }
  const from = bounds?.from ?? frames.startTime;
  const to = bounds?.to ?? frames.startTime + frames.sampleCount / frames.rate;
  const first = Math.round((from - frames.startTime) / frames.hop);
  const n = Math.min(
    frames.count - first,
    Math.round((to - from) / frames.hop)
  );
  const obs = observations(frames, voice, cache);
  if (
    n <= 0 ||
    !frames.speech.subarray(first, first + n).some(Boolean) ||
    !obs
  ) {
    return null;
  }
  const result = align(obs, frames, code, first, n);
  if (!result || !tracks.articulation.frameCount) {
    return null;
  }
  const { lang, path: raw, rows } = result;
  const path = boundaries(raw, lang, language.symbols);
  const times = Float64Array.from([
    ...path.map((p) => from + p.from * frames.hop),
    to,
  ]);
  const scorer = createSpanScorer(
    frames,
    tracks.landmarks,
    tracks.articulation
  );
  const context = {
    rows,
    models: timings[lang],
    templates,
    times,
    scorer,
    language,
  };
  const spans = path.map((p, i) => [span(p, i, context)]);
  return { times, spans, path };
}
