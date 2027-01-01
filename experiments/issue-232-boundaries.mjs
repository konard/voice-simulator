/** Can changing search costs alone recover every reference start? Unlicense. */
import { errorRate, syllabifyTokens } from '../src/index.js';
import {
  decoderSettings,
  analyzeForDecode,
  prepareIpaDecode,
  resultOf,
} from '../src/recognition/decode-pipeline.js';
import { decodeSearch } from '../src/recognition/decode-search.js';
import {
  DECODE_SENTENCES,
  DECODER_VOICES,
  renderDecoderText,
  plannedPhones,
} from '../tests/helpers/decoder-material.js';

// Mirror the word-by-word reference in tests/recognition-decode.test.js.
function referenceStarts(plan, language) {
  const words = new Map();
  const starts = new Map();
  for (const { token, start } of plan.segments) {
    if (
      !token ||
      starts.has(token) ||
      !['vowel', 'consonant'].includes(token.kind)
    ) {
      continue;
    }
    starts.set(token, start);
    if (!words.has(token.word)) {
      words.set(token.word, []);
    }
    words.get(token.word).push(token);
  }
  return [...words.values()].flatMap((tokens) =>
    syllabifyTokens(tokens, { language }).map((s) => starts.get(s[0]))
  );
}

// Ignore costs, phone labels and the beam. A segment can participate in
// a complete reading iff the prefix and suffix both have paths.
function reachable({ times, spans }) {
  const prefix = new Uint8Array(times.length);
  const suffix = new Uint8Array(times.length);
  prefix[0] = 1;
  suffix[times.length - 1] = 1;
  for (let i = 0; i < spans.length; i++) {
    if (prefix[i]) {
      for (const { to } of spans[i]) {
        prefix[to] = 1;
      }
    }
  }
  const starts = [];
  const edges = new Set();
  for (let i = spans.length - 1; i >= 0; i--) {
    let phone = false;
    for (const { to, pause } of spans[i]) {
      if (!suffix[to]) {
        continue;
      }
      suffix[i] = 1;
      if (!prefix[i]) {
        continue;
      }
      edges.add(times[i]);
      edges.add(times[to]);
      if (!pause) {
        phone = true;
      }
    }
    if (phone) {
      starts.push(times[i]);
    }
  }
  return { starts: starts.reverse(), edges: [...edges] };
}

// Relax the common-path constraint. For ordered equal-width windows,
// assigning the earliest unused eligible time maximizes the match count.
function missing(expected, starts) {
  let next = 0;
  return expected.filter((time) => {
    while (next < starts.length && starts[next] < time - 0.05 - 1e-9) {
      next++;
    }
    if (next === starts.length || starts[next] > time + 0.05 + 1e-9) {
      return true;
    }
    next++;
    return false;
  });
}

function inspect(plan, samples, voice, language, renderedSeeds) {
  const options = { voice, language, nbest: 10, renderedSeeds };
  const settings = decoderSettings(16000, options);
  const analysis = analyzeForDecode(samples, 16000, options, settings);
  const { prepared, templates } = prepareIpaDecode(analysis, settings);
  const search = decodeSearch(prepared, settings.language, {
    ...settings,
    lattice: false,
  });
  const result = resultOf(analysis, settings, prepared, templates, search);
  const { starts, edges } = reachable(prepared);
  const expected = referenceStarts(plan, language);
  const boundaries = [
    ...new Set(
      plannedPhones(plan).flatMap((phone) => [phone.start, phone.end])
    ),
  ];
  const misses = missing(expected, starts);
  const outside = boundaries.filter(
    (time) => !edges.some((t) => Math.abs(time - t) <= 0.02 + 1e-9)
  );
  const nearest = misses.map((time) => ({
    time,
    previous: starts.findLast((x) => x <= time),
    next: starts.find((x) => x >= time),
  }));
  const times = result.segments.flatMap((s) => [s.start, s.end]);
  const phones = plannedPhones(plan).map(({ ipa }) => ipa);
  const rates = result.nbest.map(
    ({ ipa }) => errorRate(phones, ipa, 'phone').rate
  );
  if (!rates.length) {
    throw new Error('No valid reading');
  }
  return {
    per: rates[0],
    best: Math.min(...rates),
    found: boundaries.filter((time) =>
      times.some((t) => Math.abs(time - t) <= 0.02)
    ).length,
    countError: Math.abs(result.syllables.length - expected.length),
    onTime: expected.filter(
      (time, i) =>
        Math.abs(time - (result.syllables[i]?.start ?? Infinity)) <= 0.05
    ).length,
    syllables: expected.length,
    missed: misses.length,
    boundaries: boundaries.length,
    outside: outside.length,
    nearest,
  };
}

for (const [language, sentences] of Object.entries(DECODE_SENTENCES)) {
  for (const [i, text] of sentences.entries()) {
    for (const [preset, voice] of Object.entries(DECODER_VOICES)) {
      const { plan, samples } = renderDecoderText(text, voice, 16000, language);
      for (const renderedSeeds of [false, true, 'tuned']) {
        const row = inspect(plan, samples, voice, language, renderedSeeds);
        console.log(
          JSON.stringify({ language, i, preset, renderedSeeds, ...row })
        );
      }
    }
  }
}
