/** Monophonic vocal score. Time the gestures before computing coarticulation,
 * then replace speech intonation with musical pitch targets. */
import { pitchBeforePhonation } from '../acoustics/glottis.js';
import { parseIpa } from '../ipa/parse.js';
import { MARKUP_LIMITS } from '../markup/builder.js';
import { planUtterance } from './plan.js';

const between = (value, min, max) =>
  Number.isFinite(value) && value >= min && value <= max;
function validNote({ seconds, hz, style = 'sing', gain = 1, vibrato = 0 }) {
  return (
    between(seconds, 0.05, 8) &&
    between(vibrato, 0, 100) &&
    between(hz, 60, 600) &&
    between(gain, 0.1, 1) &&
    ['sing', 'kick', 'snare', 'hat', 'growl', 'chirp'].includes(style)
  );
}

// The speech planner merges adjacent pauses by replacing their duration.
// In a score every rest counts, even at the beginning or end of the phrase.
function combineRests(tokens) {
  const result = [];
  for (const token of tokens) {
    const previous = result.at(-1);
    if (token.kind === 'pause' && previous?.kind === 'pause') {
      const seconds = (previous.seconds ?? 0) + (token.seconds ?? 0);
      if (seconds > MARKUP_LIMITS.maxPauseSeconds) {
        throw new RangeError('Vocal score rest too long');
      }
      previous.seconds = seconds;
      previous.symbol = `(${Number(seconds.toFixed(9))})`;
    } else {
      result.push(token);
    }
  }
  return result;
}

function scoreDurations(tokens, unknown, notes) {
  if (
    !Array.isArray(notes) ||
    !notes.length ||
    notes.length > 128 ||
    !notes.every(validNote) ||
    unknown.length
  ) {
    throw new RangeError('Invalid vocal score');
  }
  const words = [];
  for (const token of tokens) {
    if (token.kind === 'pause') {
      continue;
    }
    if (token.kind !== 'vowel' && token.kind !== 'consonant') {
      throw new TypeError('Expected IPA phones or rests');
    }
    (words[token.word] ??= []).push(token);
  }
  if (words.length !== notes.length) {
    throw new RangeError('Expected one note per IPA word');
  }
  // Keep consonant attacks short when sustaining a syllable.
  return tokens.map((token) => {
    if (token.kind === 'pause') {
      return token.seconds ?? 0;
    }
    const word = words[token.word];
    const { seconds } = notes[token.word];
    const vowels = word.filter((phone) => phone.kind === 'vowel').length;
    if (!vowels) {
      return seconds / word.length;
    }
    const consonant = Math.min(0.065, seconds / word.length);
    return token.kind === 'vowel'
      ? (seconds - (word.length - vowels) * consonant) / vowels
      : consonant;
  });
}

function contour({ style, hz }, position, elapsed) {
  switch (style) {
    case 'kick':
      return hz * (0.75 + 1.2 * Math.exp(-35 * elapsed));
    case 'chirp':
      return hz * (1 + 0.42 * Math.sin(Math.PI * position));
    case 'growl':
      return hz * (1 - 0.16 * position + 0.04 * Math.sin(52 * elapsed));
    default:
      return hz;
  }
}

function applyNote(plan, note, start, end, previous) {
  const { channels: c, frameRate } = plan;
  const { style, gain = 1 } = note;
  const percussion = ['kick', 'snare', 'hat'].includes(style);
  for (let i = Math.ceil(start * frameRate); i < end * frameRate; i++) {
    const elapsed = i / frameRate - start;
    const position = elapsed / (end - start);
    const envelope = Math.min(
      1,
      elapsed / 0.012,
      (end - i / frameRate) / 0.012
    );
    const cents =
      (note.vibrato ?? 0) *
      Math.min(1, elapsed / 0.15) *
      Math.sin(2 * Math.PI * 5.5 * elapsed);
    const target = contour(note, position, elapsed) * 2 ** (cents / 1200);
    // Log-frequency glide over the first 25 ms of consecutive sung notes.
    const pitch = previous
      ? previous * (target / previous) ** Math.min(1, elapsed / 0.025)
      : target;
    c.creak[i] = style === 'growl' ? 0.65 * envelope : 0;
    c.harsh[i] = style === 'growl' ? 0.85 * envelope : 0;
    c.falsetto[i] = style === 'chirp' ? 0.65 * envelope : 0;
    c.f0[i] = pitchBeforePhonation(pitch, c.creak[i], c.falsetto[i]);
    const level =
      gain *
      envelope *
      (percussion ? Math.exp(-Math.max(0, elapsed - 0.08) * 18) : 1);
    for (const key of ['lungPressure', 'loudness', 'frication', 'aspiration']) {
      c[key][i] *= level;
    }
  }
}

export function planInstrument(ipa, notes, options = {}) {
  const parsed = parseIpa(ipa);
  const tokens = combineRests(parsed.tokens);
  const durations = scoreDurations(tokens, parsed.unknown, notes);
  const plan = planUtterance(tokens, {
    ...options,
    modes: options.modes ?? parsed.modes,
    breaths: false,
    durations,
  });
  const spans = [];
  for (const { token, start, end } of plan.segments) {
    if (!token || token.word < 0) {
      continue;
    }
    const span = (spans[token.word] ??= { start });
    span.end = end;
  }
  spans.forEach(({ start, end }, i) => {
    const prev = notes[i - 1];
    const glide =
      prev &&
      (prev.style ?? 'sing') === 'sing' &&
      (notes[i].style ?? 'sing') === 'sing' &&
      spans[i - 1].end === start;
    applyNote(plan, notes[i], start, end, glide ? prev.hz : null);
  });
  return plan;
}
