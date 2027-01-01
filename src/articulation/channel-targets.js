import { DEFAULT_HEAD, normalizeHeadConfig } from '../head-config.js';
import {
  COARTICULATION_RESISTANCE,
  NEUTRAL_VOWEL,
  resistance,
} from './phones.js';
import { consonantJaw, teethGap } from './teeth.js';
import { effortJaw } from './effort.js';
import { LIP_PROTRUSION } from './vowel-space.js';

const CONSONANT_SHAPE = new Set([
  'lipArea',
  'tongueArea',
  'tongueLocation',
  'tongueWidth',
]);
/** Manners that close the velum: the pressure behind them needs it. */
const OBSTRUENTS = new Set([
  'plosive',
  'click',
  'fricative',
  'lateral-fricative',
  'trill',
]);

const DEFAULTS = {
  ...NEUTRAL_VOWEL,
  rhotic: 0,
  palatalization: 0,
  lipAmount: 0,
  lipArea: 2,
  tongueAmount: 0,
  tongueArea: 2,
  tongueLocation: 0.8,
  tongueWidth: 0.05,
  velum: 0,
  voicing: 1,
  aspiration: 0,
  glottalClosure: 0,
  frication: 0,
  sibilance: 0,
  trill: 0,
  lateral: 0,
  jaw: teethGap(NEUTRAL_VOWEL, { jawRange: 1 }),
  lipProtrusion: 0,
  larynxHeight: 0,
  tongueRoot: 0,
  loudness: 1,
  f0: 120,
  lungPressure: 800,
  adduction: 0.5,
  foldTension: 1,
  effort: 0,
  tension: 0,
  whisper: 0,
  breath: 0,
  creak: 0,
  falsetto: 0,
  harsh: 0,
};

export { DEFAULTS };

/** The consonant segment a release segment belongs to. */
function closureOf(segments, index) {
  for (let previous = index - 1; previous >= 0; previous--) {
    if (segments[previous].kind === 'consonant') {
      return segments[previous];
    }
  }
  return null;
}

/** Tongue-body target of a consonant or release: own position and resistance. */
function tongueBody(segment, name, levels) {
  const own = resistance(segment.token, levels);
  return { value: own[name], strength: own.resistance };
}

/**
 * A pause holds the lips spread and the velum raised, but it does not stop
 * the anticipation: lips and velum can move during the silence before a
 * sound (`limiting: false` in dynamics.js).
 */
const REST = Object.freeze({ value: 0, limiting: false });

/**
 * Rounding: vowels, rounded and labialized consonants and pauses hold it;
 * other consonants leave it free.
 */
function roundingTarget(segment) {
  if (segment.kind === 'vowel') {
    return {
      value: Math.max(segment.vowel.rounding, segment.target.rounding ?? 0),
      strength: 1,
    };
  }
  if (segment.kind === 'pause') {
    return { ...REST, strength: segment.strength > 0 ? 1 : 0 };
  }
  const target = segment.kind === 'consonant' ? segment.target : {};
  const lipRound = target.lipAmount && target.lipArea > 0.2 ? 1 : 0;
  const value = Math.max(target.rounding ?? 0, lipRound);
  return { value, strength: value > 0 ? 1 : 0 };
}

/**
 * Velum: nasals and nasal vowels open it, obstruents and pauses close it,
 * other sounds leave it free.
 */
function velumTarget(segment) {
  if (segment.soundOf) {
    // A sound holds its velum: a laugh before `n` is not nasal.
    return { value: segment.target.velum ?? 0, strength: 1 };
  }
  if (segment.kind === 'vowel') {
    const value = segment.target.velum ?? 0;
    return { value, strength: value > 0 ? 1 : 0 };
  }
  if (segment.kind === 'pause') {
    return { ...REST, strength: segment.strength > 0 ? 1 : 0 };
  }
  if (segment.kind === 'release') {
    return { value: 0, strength: 1 };
  }
  const { phoneme } = segment.token;
  if (segment.target.velum > 0) {
    return { value: segment.target.velum, strength: 1 };
  }
  const own = OBSTRUENTS.has(phoneme.manner) && phoneme.place !== 'glottal';
  return { value: 0, strength: own ? 1 : 0 };
}

function tongueTarget(segments, index, name, levels) {
  const segment = segments[index];
  if (segment.kind === 'vowel') {
    return { value: segment.vowel[name], strength: 1 };
  }
  if (segment.kind === 'consonant' || segment.kind === 'release') {
    return tongueBody(segment, name, levels);
  }
  return { value: DEFAULTS[name], strength: 0 };
}

function rhoticTarget(segment) {
  if (segment.kind === 'vowel') {
    return { value: segment.vowel.rhotic ? 1 : 0, strength: 1 };
  }
  const value = segment.kind === 'consonant' ? (segment.target.rhotic ?? 0) : 0;
  return { value, strength: value > 0 ? 1 : 0 };
}

/**
 * Lip and tongue-tip shape: own in consonants and in the noise parts of a
 * sound (src/articulation/sounds.js, issue 56: the place of `h`, so that
 * the noise does not depend on the consonant before), free elsewhere.
 */
function shapeTarget(segments, index, name) {
  const segment = segments[index];
  const source =
    segment.kind === 'consonant' || segment.noise
      ? segment
      : segment.kind === 'release'
        ? closureOf(segments, index)
        : null;
  return source
    ? { value: source.target[name], strength: 1 }
    : { value: DEFAULTS[name], strength: 0 };
}

/** Consonant channels that raise the jaw (see teethGap()). */
const JAW_CHANNELS = [
  'tongueAmount',
  'tongueLocation',
  'lipAmount',
  'sibilance',
];

/**
 * Jaw: the incisor gap of today's formula (teethGap()) on the targets of
 * the segment. Vowels hold their gap; a consonant pulls the jaw towards the
 * gap it raises it to with the weight of that raise, so that the
 * consonant's middle has the gap of teethGap() between its vowels; pauses
 * and sounds that do not raise the jaw leave it free.
 */
function jawTarget(segments, index, levels, head) {
  const segment = segments[index];
  if (segment.kind === 'pause') {
    return { value: DEFAULTS.jaw, strength: 0 };
  }
  const state = {
    height: segmentTarget(segments, index, 'height', levels).value,
    backness: segmentTarget(segments, index, 'backness', levels).value,
  };
  for (const name of JAW_CHANNELS) {
    state[name] = segmentTarget(segments, index, name, levels).value;
  }
  if (segment.kind === 'vowel') {
    // Effort opens the jaw of vowels (F1 rises; src/articulation/effort.js).
    const effort = segment.effort ?? 0;
    const gap = teethGap(state, head);
    return {
      value:
        effort === 0 ? gap : Math.max(0, gap + effortJaw(effort, state.height)),
      strength: 1,
    };
  }
  const { gap, weight } = consonantJaw(state, head);
  return { value: gap, strength: weight };
}

/**
 * Lip protrusion: LIP_PROTRUSION times the rounding target, less the
 * retraction of the spread lips of a smiling vowel (`segment.lipSpread`,
 * cm, emotion-plan.js).
 */
function protrusionTarget(segment) {
  const target = roundingTarget(segment);
  if (segment.lipSpread > 0) {
    return {
      value: LIP_PROTRUSION * target.value - segment.lipSpread,
      strength: 1,
    };
  }
  return { ...target, value: LIP_PROTRUSION * target.value };
}

const TARGETS_OF = {
  height: tongueTarget,
  backness: tongueTarget,
  rounding: (segments, index) => roundingTarget(segments[index]),
  lipProtrusion: (segments, index) => protrusionTarget(segments[index]),
  rhotic: (segments, index) => rhoticTarget(segments[index]),
  velum: (segments, index) => velumTarget(segments[index]),
};

/** Value and strength of one segment for one articulation channel. */
function segmentTarget(segments, index, name, levels, head) {
  if (name === 'jaw') {
    return jawTarget(segments, index, levels, head);
  }
  if (TARGETS_OF[name]) {
    return TARGETS_OF[name](segments, index, name, levels);
  }
  if (CONSONANT_SHAPE.has(name)) {
    return shapeTarget(segments, index, name);
  }
  const segment = segments[index];
  return { value: segment.target?.[name] ?? DEFAULTS[name], strength: 1 };
}

/**
 * Targets of one articulation channel: `{value, start, end, strength}` per
 * segment, times in seconds. Strength 1 is a sound with its own target;
 * below 1 the input mixes the value with the straight line between the
 * neighbouring targets of strength 1 (src/articulation/dynamics.js).
 * @param {object[]} segments Segments of a plan (`plan.segments`).
 * @param {string} name Channel name, a key of `ARTICULATORS`.
 * @param {{resistance?: Record<string, number>, head?: object}} [options]
 *   Values of the levels of `COARTICULATION_RESISTANCE` that replace the
 *   defaults; the head whose `jawRange` scales the `jaw` targets.
 */
export function channelTargets(segments, name, options = {}, output = []) {
  const levels = options.resistance
    ? { ...COARTICULATION_RESISTANCE.levels, ...options.resistance }
    : COARTICULATION_RESISTANCE.levels;
  const head =
    name === 'jaw' ? normalizeHeadConfig(options.head ?? DEFAULT_HEAD) : null;
  output.length = segments.length;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    const target = segmentTarget(segments, index, name, levels, head);
    const row = (output[index] ??= {});
    row.value = target.value;
    row.start = segment.start;
    row.end = segment.end;
    row.strength = target.strength;
    row.limiting = target.limiting;
  }
  return output;
}
