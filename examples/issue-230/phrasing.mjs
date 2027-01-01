// Restart the speaker's pitch envelope at each intonation phrase. The
// original plan still supplies stress and punctuation.
import { parseIpa } from '../../src/ipa/parse.js';
import { planUtterance } from '../../src/articulation/plan.js';
import {
  englishAuxiliary,
  MIN_PHRASE_SYLLABLES,
  MAX_PHRASE_SYLLABLES,
} from '../../src/g2p/phrasing.js';
import { intonationPhrases } from '../../src/articulation/prosody.js';

// Share the same time basis with the least-squares fit. The Gaussian rise
// spans 26% of a phrase, capped at 480 ms to avoid stretching one accent
// across multiple words. Use semitones for the additive terms.
export function visitPitch(plan, visit) {
  const {
    frameRate,
    channels: { f0 },
    head,
  } = plan;
  const phrases = intonationPhrases(plan.segments);
  let first = 0;
  for (const [i, { nuclei }] of phrases.entries()) {
    const start = nuclei[0].start;
    const end = nuclei.at(-1).end;
    const next = phrases[i + 1]?.nuclei[0].start;
    const last =
      next === undefined
        ? f0.length
        : Math.round((frameRate * (end + next)) / 2);
    const span = Math.max(end - start, 0.2);
    const width = Math.min(0.48, span * 0.26);
    for (let j = first; j < last; j++) {
      const seconds = Math.max(0, j / frameRate - start);
      const progress = Math.min(1, seconds / span);
      const rise = Math.exp(-0.5 * (seconds / width) ** 2);
      const tune = 12 * Math.log2(f0[j] / head.pitch);
      visit(j, rise, progress, tune);
    }
    first = last;
  }
}

export function phrasePitch(plan, { onset, fall, accent, base = 198 }) {
  const {
    channels: { f0, larynxHeight },
    head,
  } = plan;
  visitPitch(plan, (j, rise, progress, tune) => {
    const offset = onset * rise - fall * progress + accent * tune;
    const target = base * 2 ** (offset / 12);
    larynxHeight[j] += (head.larynxPitch ?? 0) * Math.log2(target / f0[j]);
    f0[j] = target;
  });
}

// Reproduce these constants with experiments/issue-230-fit-phrasing.mjs.
export const readerPhrase = {
  base: 207,
  onset: 3.47,
  fall: 0.51,
  accent: 0.33,
};

// The English front end already splits long stretches at conjunctions. For a long
// subject or clause also consider a break before an auxiliary or a
// prepositional phrase. Give auxiliaries a three-syllable preference.
const asides = new Set(
  'also indeed now then too however therefore instead still'.split(' ')
);
const prepositions = new Set(
  'with from through before after as at for by on into in without to'.split(' ')
);

function splitClause(places, syllables) {
  if (syllables <= MAX_PHRASE_SYLLABLES) {
    return;
  }
  let best = Infinity;
  let split;
  for (const { pause, before, auxiliary } of places) {
    if (Math.min(before, syllables - before) < MIN_PHRASE_SYLLABLES) {
      continue;
    }
    const distance = Math.abs(syllables / 2 - before) - (auxiliary ? 3 : 0);
    if (distance < best) {
      best = distance;
      split = pause;
    }
  }
  if (split) {
    Object.assign(split, { symbol: ',', strength: 2, boundary: 'comma' });
  }
}

export function narrativePlan({ ipa, plan, words, modes, head }) {
  // Parse from the unmodified IPA so mode and emotion offsets apply once.
  const { tokens } = parseIpa(ipa);
  const indices = new Set(tokens.filter((t) => t.word >= 0).map((t) => t.word));
  // Avoid guessing word positions for sounds and multi-word transcriptions.
  if (
    indices.size !== words.length ||
    words.some((word, i) => word.sound || !indices.has(i))
  ) {
    return plan;
  }
  const name = (i) => words[tokens[i]?.word]?.text?.toLowerCase();

  joinAsides(tokens, name);
  let syllables = 0;
  const places = [];
  for (const [i, t] of tokens.entries()) {
    if (t.syllabic) {
      syllables++;
    }
    if (t.boundary === 'word') {
      const word = name(i + 1);
      const auxiliary = englishAuxiliary(word);
      if (auxiliary || prepositions.has(word)) {
        places.push({ pause: t, before: syllables, auxiliary });
      }
    }
    if (t.kind === 'pause' && t.strength >= 2) {
      splitClause(places, syllables);
      syllables = 0;
      places.length = 0;
    }
  }
  splitClause(places, syllables);
  return planUtterance(tokens, {
    language: 'en',
    head,
    modes,
    physics: plan.physics,
  });
}

// Coordinate fold tension, pitch and pressure around each syllable. Keep
// the planner's sentence tune and add pitch excursions relative to it.
export function narrativePitch(plan) {
  const { frameRate, channels: c, head } = plan;
  const semitones = new Float64Array(c.f0.length);
  // Width is in seconds. Truncate each Gaussian at three standard deviations.
  const bump = (centre, width, height) => {
    const first = Math.max(0, Math.floor((centre - 3 * width) * frameRate));
    const last = Math.min(
      semitones.length,
      Math.ceil((centre + 3 * width) * frameRate)
    );
    for (let i = first; i < last; i++) {
      const d = (i / frameRate - centre) / width;
      semitones[i] += height * Math.exp(-0.5 * d * d);
    }
  };
  for (const { nuclei } of intonationPhrases(plan.segments)) {
    let previous = -1;
    for (const [index, n] of nuclei.entries()) {
      const stressed = Boolean(n.token.stress);
      const duration = n.end - n.start;
      const width = Math.min(0.11, 0.045 + duration * 0.27);
      const strong = stressed && n.start - previous > 0.45;
      if (strong) {
        previous = n.start;
      }
      const final = index === nuclei.length - 1;
      const height = (strong ? 6.1 : stressed ? 3.4 : 1.3) * (final ? 0.53 : 1);
      const centre = n.start + duration * (strong ? 0.27 : 0.6);
      bump(centre, width, height);
      bump(centre + width * 1.55, width * 0.9, -height * 0.68);
      if (index === 0 && stressed) {
        bump(n.start - 0.06, 0.18, 3.1);
      }
    }
  }
  visitPitch(plan, (j, rise, progress, tune) => {
    const local = semitones[j];
    const offset = 0.42 * tune - 1.9 * progress + local;
    const target = 212 * 2 ** (offset / 12);
    c.larynxHeight[j] += (head.larynxPitch ?? 0) * Math.log2(target / c.f0[j]);
    c.f0[j] = target;
    c.tension[j] += 0.024 * local - 0.055 * progress;
    const db = 0.55 * local - 1.5 * progress;
    c.lungPressure[j] *= 2 ** (db / 9);
    c.loudness[j] *= 2 ** (db / 6);
  });
}

function joinAsides(tokens, name) {
  // One short parenthesis can ride on the same breath. Leave the final
  // comma in a fragment alone, as well as marked question contours.
  let previous;
  for (const [i, t] of tokens.entries()) {
    if (t.kind !== 'pause') {
      continue;
    }
    if (
      t.boundary === 'comma' &&
      previous?.boundary === 'comma' &&
      !t.contour &&
      !previous.contour &&
      name(i + 1) &&
      asides.has(name(i - 1))
    ) {
      for (const pause of [previous, t]) {
        Object.assign(pause, { symbol: ' ', strength: 0, boundary: 'word' });
      }
    }
    previous = t;
  }
}
