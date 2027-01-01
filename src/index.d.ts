/**
 * Type definitions for voice-simulator: physical 3D voice simulation.
 */

import type { Engine, EngineName } from './api-acoustics.js';
import type {
  EnclosureOptions,
  HeadPresetName,
  MicrophoneOptions,
  RoomPreset,
  RoomSpec,
} from './api-voice.js';
import type { Teeth } from './api-geometry.js';

import type {
  AccentDefinition,
  AccentOption,
  AccentSettings,
} from './accent/index.js';
import type { ArticulationOffsets } from './session/voice-session.js';

/** Streaming voice fitting, including voiced audio progress for the current speaker. */
export {
  createVoiceSession,
  copyVoice,
  type ArticulationOffsets,
  type VoiceSession,
  type VoiceSessionOptions,
  type VoiceSessionState,
  type VoiceSessionEvents,
  type VoiceSessionPass,
  type VoiceSessionRecognition,
  type CopyVoiceResult,
} from './session/voice-session.js';

export * from './api-acoustics.js';
export * from './api-geometry.js';
export * from './api-voice.js';

type CoreLanguage = 'en' | 'ru' | 'hi' | 'zh';
export type LanguageCode =
  | CoreLanguage
  | 'es'
  | 'fr'
  | 'pt'
  | 'id'
  | 'bn'
  | 'ar'
  | 'ur';
export {
  identifyLanguage,
  languageShares,
  type LanguageSpan,
  type LanguageShare,
  type LanguageIdentification,
  type LanguageIdentificationOptions,
} from './recognition/language-id.js';
export {
  ipaToText,
  type IpaToTextOptions,
  type IpaToTextResult,
  type RecognitionSound,
  type RecognitionWord,
  type RecognitionSyllable,
} from './recognition/ipa-to-text.js';
/**
 * Head parameters by key (see HEAD_PARAMETERS). The speaker habits of
 * issue 40 add to the free articulator channels in tractShape:
 * `jawPosture` (cm of incisor gap, -0.2 to 0.6), `lipPosture` (cm of lip
 * protrusion, -0.3 to 0.6, negative spreads the lips), `larynxPosture`
 * (cm, -1 to 1, negative lowers the larynx) and `tongueRootPosture`
 * (-1 to 1). Two optional couplings, off at 0, shape the pitch:
 * `intrinsicPitch` (semitones between the closest and the most open
 * vowel, 0 to 3) and `larynxPitch` (cm the larynx rises per octave above
 * the speaker pitch, 0 to 1).
 */
export type HeadConfig = Record<string, number>;
export type SolverName = 'waveguide' | 'fdtd2d' | 'fdtd3d';
/** Voice source: the LF pulse model or the physical vocal folds. */
export type SourceName = 'lf' | 'folds';
export type OutputMode = 'flow' | 'microphone';

export interface Language {
  code: LanguageCode;
  name: string;
  native: string;
  sample: string;
}

/**
 * Where a word's pronunciation came from. `heteronym`: an English word
 * spelled one way and spoken two ways (`record`, `read`), read as fits
 * the words around it.
 */
export type WordSource =
  | 'dictionary'
  | 'morphology'
  | 'rules'
  | 'heteronym'
  | 'exception'
  | 'pinyin'
  | 'unknown';

export interface Word {
  text: string;
  lang: string;
  /**
   * The word as spoken in its phrase: a Russian preposition or particle
   * (`из`, `на`, `не`, `же` ...) has the reduced, assimilated form it takes
   * next to the word it leans on (`из дома` gives ɪz, then ˈdomə).
   */
  ipa: string;
  source?: WordSource;
  /**
   * For a heteronym: the part of speech that chose its reading (`N` noun,
   * `A` adjective, `V` verb, `D` past tense or participle), or the tags of
   * the reading when a neighbouring word or the default chose it.
   */
  tag?: string;
  pinyin?: string;
  /** The written text the word was read from (before verbalisation). */
  original?: string;
  sourceStart?: number;
  sourceEnd?: number;
  token?: number;
  /** Range of the part of the token this word reads (`3` of `3/4/2024`). */
  partStart?: number;
  partEnd?: number;
  linkingR?: boolean;
}

/** Accent codes of ACCENTS (docs/accents.md). */
export type AccentCode =
  | 'en-US'
  | 'en-GB'
  | 'en-AU'
  | 'en-IN'
  | 'en-CA'
  | 'en-x-ru'
  | 'en-x-hi'
  | 'en-x-zh'
  | 'ru-RU'
  | 'ru-x-north'
  | 'ru-x-south'
  | 'ru-x-en'
  | 'ru-x-hi'
  | 'ru-x-zh'
  | 'hi-IN'
  | 'hi-x-east'
  | 'hi-x-en'
  | 'hi-x-ru'
  | 'hi-x-zh'
  | 'zh-CN'
  | 'zh-TW'
  | 'zh-x-south'
  | 'zh-x-en'
  | 'zh-x-ru'
  | 'zh-x-hi';

export interface Transcription {
  lang: string;
  /** Accent code of the language (en-US, en-x-ru, zh-TW, ...). */
  accent?: AccentCode | string | null;
  /** Strength of the accent, 0 to 1. */
  accentLevel?: number | null;
  ipa: string;
  words: Word[];
  /** Mode spans of the speech markup, in IPA word indexes. */
  modes?: ModeSpan[];
  /** Warnings of the markup parser (unknown or unclosed tags). */
  warnings?: MarkupWarning[];
}

// Speech markup (docs/markup.md)
export interface Phonation {
  breathy: number;
  creaky: number;
  /** Positive pressed, negative lax. */
  tension: number;
  falsetto: number;
  harsh: number;
  whisper: number;
}

export interface Emotion {
  /** Acoustic observation already represented by the mode's physical fields. */
  realized?: boolean;
  /** A name of EMOTION_PRESETS, e.g. 'angry'; 'neutral' by default. */
  name: string;
  /** 0 … 1; 1 when a named emotion is written without one. */
  intensity: number;
  arousal: number;
  valence: number;
  dominance: number;
}

/** A speech mode: how a stretch of speech is spoken. */
export interface Mode {
  /** Vocal effort 0 … 1 (0.5 normal) at the start and the end of a span. */
  effort: number;
  effortEnd: number;
  /** Level change in dB. */
  gain: number;
  /** Speech rate factor (1.3 is 30% faster). */
  rate: number;
  /** Pitch shift in semitones. */
  pitch: number;
  /** Factor of the pitch range. */
  range: number;
  /** -0.5 reduced, 0 none, 0.5 moderate, 1 strong. */
  emphasis: number;
  phonation: Phonation;
  emotion: Emotion;
  tune: string | null;
  lang: string | null;
}

/** Mode overrides; unspecified properties retain their neutral defaults. */
export type PartialMode = Partial<Omit<Mode, 'phonation' | 'emotion'>> & {
  phonation?: Partial<Phonation>;
  emotion?: Partial<Emotion>;
};

/**
 * A mode over IPA words `from` … `to` (exclusive), or over the sound
 * `sound` (its index among the `⸨…⸩` of the IPA).
 */
export type ModeSpan<T = Mode> =
  | { from: number; to: number; mode: T }
  | { sound: number; mode: T };

/** A mode of a plan from `start` to `end` seconds. */
export type PlanMode = Mode & { start: number; end: number };

export interface PlanSound {
  name: string;
  start: number;
  end: number;
}

export interface MarkupWarning {
  position: number;
  message: string;
}

export interface ParsedMarkup {
  markup: 'ssml' | 'inline' | null;
  /** The text without the markup. */
  text: string;
  /** Input offset of every character of `text`. */
  offsets: number[];
  /** Mode spans in `text` offsets (`end` exclusive). */
  spans: { start: number; end: number; mode: Mode }[];
  breaks: { at: number; seconds: number }[];
  sounds: { at: number; name: string; duration: number | null }[];
  /** Words given in IPA (`phoneme`, `[ipa …]`). */
  overrides: { start: number; end: number; ipa: string }[];
  /** Ranges of `sub` and `say-as` in the input. */
  sources: {
    start: number;
    end: number;
    sourceStart: number;
    sourceEnd: number;
    original: string;
  }[];
  warnings: MarkupWarning[];
  lang: string | null;
}

export declare class MarkupError extends Error {
  /** Offset in the input. */
  position: number;
}
export declare const MARKUP_LIMITS: Readonly<{
  maxLength: number;
  maxDepth: number;
  maxElements: number;
  maxPauseSeconds: number;
}>;
export declare const MARKUP_NAMESPACE: string;
export declare const MODE_DEFAULTS: Readonly<Mode>;
export declare const SOUND_NAMES: readonly string[];
/** Tune labels of the markup (issue 51): `{IK4 … IK4}`, `[tune IK4]`, `<vs:tune name="IK4">`. */
export declare const TUNE_LABELS: readonly string[];
export declare const SOUND_DURATION: number;

// Paralinguistic sounds (issue 56)
/** A part of a sound recipe. */
export interface SoundPart {
  /** IPA phone that gives the tract shape. */
  phone: string;
  seconds: number;
  /** Glottal noise instead of voice. */
  noise?: boolean;
  /** Level in dB re a vowel at the start and the end of the part. */
  level?: [number, number];
  /** Pitch in semitones re the voice (or the syllable before). */
  pitch?: [number, number];
  phonation?: Partial<Phonation>;
}
export interface SoundRecipe {
  /** Default length in seconds. */
  seconds: number;
  description: string;
  /** Calls of a laugh or a cough: `duration` sets their number. */
  calls?: { seconds: number; count: number; min: number; max: number };
  /** `'before'`: the pitch is re the syllable before. */
  reference?: 'voice' | 'before';
  parts(context: { calls?: number; language?: string | null }): SoundPart[];
}
/** The recipes of the sounds (docs/markup.md). */
export declare const SOUNDS: Readonly<Record<string, SoundRecipe>>;
/** IPA of `filler` and `um` per language. */
export declare const FILLERS: Readonly<
  Record<'filler' | 'um', Readonly<Record<'en' | 'ru' | 'hi' | 'zh', string>>>
>;
/** Constants of the `breaths` option. */
export declare const BREATHS: Readonly<{
  minPause: number;
  base: number;
  perSyllable: number;
  max: number;
  gap: number;
  before: number;
}>;
export declare function isSound(name: string): boolean;
/** Calls of a laugh or cough of `seconds`: round(seconds / 0.2…), 1 to 12. */
export declare function soundCalls(
  name: string,
  seconds?: number | null
): number | null;
/** Seconds of a sound token at rate 1. */
export declare function soundSeconds(token: {
  name: string;
  duration?: number;
}): number;
/** Plan segments of a sound token. */
export declare function soundSegments(
  token: { name: string; duration?: number; mode?: object },
  context?: { seconds?: number; language?: string | null }
): object[];
export declare const EMOTIONS: Readonly<
  Record<string, readonly [number, number, number]>
>;
/**
 * Parse speech markup: SSML when the text starts with `<speak` (unless
 * `markup` is false), inline tags with `markup: true`, otherwise plain.
 * Malformed SSML throws `MarkupError`; inline parsing never throws.
 */
export declare function parseMarkup(
  text: string,
  options?: {
    markup?: boolean;
    head?: { pitch?: number };
    limits?: Partial<typeof MARKUP_LIMITS>;
  }
): ParsedMarkup;
export declare function isSsml(text: string): boolean;
export declare function createMode(fields?: Partial<Mode>): Mode;
export declare function composeMode(outer: Mode, change?: object): Mode;
/** The mode of `plan.modes` at `time` seconds. */
export declare function modeAt(
  plan: { modes: PlanMode[] },
  time: number
): PlanMode;

export interface TimelineSyllable {
  ipa: string;
  /** 0 unstressed, 1 primary, 2 secondary. */
  stress: number;
  /** Seconds from the start of the audio. */
  start: number;
  end: number;
  /** Letters that spell the syllable, when the word is read as written. */
  text?: string;
  sourceStart?: number;
  sourceEnd?: number;
  /** Letters of the spoken word for this syllable, in a verbalised word. */
  spoken?: string;
  /** Index of the spoken word (into `word.spoken.split(' ')`). */
  spokenWord?: number;
  /** Range of the part of the token this spoken word reads (date, time, money, unit). */
  partStart?: number;
  partEnd?: number;
}

export interface TimelineWord {
  text: string;
  /** The sound a written filler or laughter is read as (`um`, `laugh`). */
  sound?: string;
  /** Spoken words joined by a space, when the word is not read as written. */
  spoken?: string;
  lang: string;
  ipa: string;
  start: number;
  end: number;
  /** Range of the source text (null when it cannot be mapped). */
  sourceStart: number | null;
  sourceEnd: number | null;
  syllables: TimelineSyllable[];
}

export interface Timeline {
  duration: number;
  /** Words; a written filler or laughter (`um`, `hahaha`) is a word with `sound`. */
  words: TimelineWord[];
  /** Sounds of the utterance (markup, written and breaths); not words. */
  sounds: PlanSound[];
}

export interface Plan {
  physics?: 'classic' | 'continuous';
  tokens: object[];
  segments: object[];
  head: HeadConfig;
  frameRate: number;
  frameCount: number;
  duration: number;
  /**
   * Control channels at `frameRate`, among them `whisper` (0 … 1, issue
   * 53): 1 in a whisper and in voiceless or whispered vowels and sonorants.
   */
  channels: Record<string, Float32Array>;
  /** Mode spans in seconds: sorted, not overlapping, covering the plan. */
  modes: PlanMode[];
  /**
   * Sounds (`⸨laugh⸩`, `[laugh]`, `hahaha`, `um` and the breaths of the
   * `breaths` option), in seconds.
   */
  sounds: PlanSound[];
}

export interface Mesh {
  name?: string;
  positions: Float32Array;
  indices: Uint32Array;
  normals?: Float32Array;
}

export interface AudioTier {
  name: string;
  solver: SolverName;
  sections?: number;
  dx?: number;
  sampleRate: number;
  /** Control interval in output samples (narrow-band tiers; default 32). */
  blockSize?: number;
  /**
   * Corner (Hz) of the eighth-order Butterworth output low-pass of the
   * narrow-band tiers (telephone, narrowband, wideband), applied at the
   * solver rate and again at the output rate.
   */
  bandLimit?: number;
  cost: number;
}

export interface VisualTier {
  name: string;
  meshLod: number;
  field: boolean;
  cost: number;
}

export interface RenderOptions {
  sampleRate?: number;
  sections?: number;
  solver?: SolverName | string;
  /** Voice source (default `'lf'`); unknown names throw `Unknown source`. */
  source?: SourceName;
  /**
   * Source-tract interaction (default DEFAULT_INTERACTION; folds only, CPU
   * solvers): the folds feel the waves of the vocal tract and, with
   * `subglottal` (default: as `interaction`), of the trachea. With `'lf'`
   * it throws `Interaction needs source: 'folds'`.
   */
  interaction?: boolean;
  /** Couple the subglottal tract (trachea and bronchi) under interaction. */
  subglottal?: boolean;
  seed?: string | number;
  /** Output samples between two updates of the tract (default 32). */
  blockSize?: number;
  /**
   * With a corner (Hz), the output low-pass is eighth-order Butterworth at
   * min(bandLimit, 0.45 sampleRate) instead of fourth order at
   * min(0.45 sampleRate, 20000), at the solver rate and again at the
   * output rate.
   */
  bandLimit?: number;
  head?: HeadConfig;
  dx?: number;
  /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
  openingDetail?: 1 | 5 | 10;
  model?: object;
  output?: OutputMode;
  kernel?: 'wasm' | 'js';
  /** WebGPU device for the 3D solver (render with renderAsync). */
  device?: GPUDeviceLike;
  /**
   * Start at sample `Math.round(startTime * sampleRate)` of the utterance
   * (s, default 0) with a silent solver and listener (issue 29); see
   * `restoreSources`.
   */
  startTime?: number;
  /**
   * The engine of renderPlan and renderPlanAsync (default `'auto'`: Rust
   * when it loads, else JavaScript); see createEngine.
   */
  engine?: EngineName | Engine;
  /** Threads of the engine (default 1); see createEngine. */
  threads?: number | 'auto';
  /** WebAssembly SIMD build of the Rust engine (default `'auto'`). */
  simd?: 'auto' | boolean;
}

/** A WebGPU GPUDevice (typed loosely so the package needs no WebGPU types). */
export type GPUDeviceLike = object;

export interface SynthesizeOptions {
  /** Exact gesture dynamics and flow-balanced LF pulses. Defaults to classic for PCM compatibility. */
  physics?: 'classic' | 'continuous';
  lang?: 'auto' | LanguageCode;
  articulationOffsets?: ArticulationOffsets;
  /** Accent of the language (code, region such as "GB", {code, strength} or definition). */
  accent?: AccentOption;
  /** Strength of the accent when the option has none, 0 to 1 (default 1). */
  accentLevel?: number;
  /** Weak, unstressed English function words inside a phrase (default true). */
  weakForms?: boolean;
  /** Pronunciations for this call only (see `textToIpa`). */
  lexicon?: CallLexicon;
  /** Treat the text as IPA. */
  ipa?: boolean;
  /** One note per IPA word. Timed IPA pauses act as rests. */
  instrument?: {
    seconds: number;
    hz: number;
    /** Peak vibrato depth in cents, 0–100. */
    vibrato?: number;
    gain?: number;
    style?: 'sing' | 'kick' | 'snare' | 'hat' | 'growl' | 'chirp';
  }[];
  /** Explicit word/sound modes, overriding marks in the input. */
  modes?: ModeSpan<PartialMode>[];
  /**
   * Speech markup (docs/markup.md): a text that starts with `<speak` is
   * SSML unless `markup` is false; `true` also reads inline tags.
   */
  markup?: boolean;
  /**
   * Breathe in between sentences (default false): an inhale in every pause
   * of 0.3 s or more after `. ? ! ‖` (not at the start),
   * `min(0.7, 0.3 + 0.03 n)` seconds before n syllables, ending 0.05 s
   * before the next word.
   */
  breaths?: boolean;
  head?: HeadConfig | 'random';
  seed?: string | number;
  /** Speaker group for `head: 'random'`. */
  preset?: HeadPresetName;
  tier?: string | number;
  solver?: SolverName;
  /** Voice source (default `'lf'`): `'folds'` is the two-mass fold model. */
  source?: SourceName;
  /**
   * Source-tract interaction (default DEFAULT_INTERACTION; folds only, CPU
   * solvers): the folds feel the waves of the vocal tract and, with
   * `subglottal` (default: as `interaction`), of the trachea. With `'lf'`
   * it throws `Interaction needs source: 'folds'`.
   */
  interaction?: boolean;
  /** Couple the subglottal tract (trachea and bronchi) under interaction. */
  subglottal?: boolean;
  sections?: number;
  dx?: number;
  /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
  openingDetail?: 1 | 5 | 10;
  sampleRate?: number;
  /** Control interval in output samples (default: the tier's, else 32). */
  blockSize?: number;
  /** Output band limit (Hz; default: the tier's, else none). */
  bandLimit?: number;
  output?: OutputMode;
  model?: object;
  /** WebGPU device for the 3D solver (synthesizeAsync, synthesizeStream). */
  device?: GPUDeviceLike;
  /**
   * Headroom in dB for loud spans (default: the largest `E + gain` of the
   * plan, at least 0): the output is lowered by it for the whole utterance.
   * A fixed number keeps several utterances comparable.
   */
  headroom?: number;
  /**
   * Loudness target in LUFS (BS.1770; for example -23 as in EBU R 128): the
   * finished samples are scaled to it, but never above a peak of 0.98. Not
   * available for `synthesizeStream`.
   */
  loudnessTarget?: number;
  /**
   * The engine that renders (default `'auto'`: Rust when it loads, else
   * JavaScript); see createEngine. Rust and JavaScript differ by up to 1e-4
   * per sample, so `'js'` gives byte-stable output.
   */
  engine?: EngineName | Engine;
  /** Threads of the engine (default 1); see createEngine. */
  threads?: number | 'auto';
  /** WebAssembly SIMD build of the Rust engine (default `'auto'`). */
  simd?: 'auto' | boolean;
}

export interface SynthesisResult extends Transcription {
  head: HeadConfig;
  plan: Plan;
  timeline: Timeline;
  sampleRate: number;
  samples: Float32Array;
  duration: number;
  /** Level change of the headroom, `-headroom` dB (0 without loud spans). */
  levelOffsetDb: number;
  /** Integrated loudness in LUFS when `loudnessTarget` was given. */
  loudness?: number;
}

// Vocal effort (docs/markup.md): `E = (effort - 0.5) * 40` dB.
export interface EffortRule {
  unit: 'dB' | 'factor' | 'st' | 'Hz';
  value: (E: number, head?: { pitch?: number }) => number;
  source: string;
}
export type EffortQuantity =
  | 'level'
  | 'lungPressure'
  | 'pitch'
  | 'f1'
  | 'f2'
  | 'f3'
  | 'tilt'
  | 'vowelDuration'
  | 'consonantDuration'
  | 'noise';
export declare const EFFORT_RULES: Readonly<
  Record<EffortQuantity, Readonly<EffortRule>>
>;
/** Limits of the pitch rule in semitones: `{min: -4, max: 12}`. */
export declare const EFFORT_PITCH_LIMITS: Readonly<{
  min: number;
  max: number;
}>;
/** Effort ramps faster than this (dB/s) get a warning. */
export declare const EFFORT_RAMP_LIMIT: number;
/**
 * Pitch rise (semitones) the fold source gives on its own at `E` dB,
 * `[E, st]` points measured on `ˈa` (issue 52, step 8).
 */
export declare const FOLD_PITCH_RISE: ReadonlyArray<readonly [number, number]>;
/** Factor on the pitch the fold tension is set for at `E` dB. */
export declare function foldPitchFactor(E: number): number;
/** The value of every rule at `E` dB (pitch in semitones re `head.pitch`). */
export declare function effortChanges(
  E: number,
  head?: { pitch?: number }
): Record<EffortQuantity, number>;
/** `(effort - 0.5) * 40`. */
export declare function effortToDecibels(effort: number): number;
/** `0.5 + decibels / 40`. */
export declare function decibelsToEffort(decibels: number): number;
/** dB SPL at 1 m: `60 + E` (effort 0.5 is conversational speech). */
export declare function effortToSpl(effort: number): number;
export declare function splToEffort(spl: number): number;
/** Mode spans whose effort changes faster than `limit` dB/s. */
export declare function fastEffortRamps(
  modes: { start: number; end: number; effort: number; effortEnd: number }[],
  limit?: number
): { start: number; end: number; rate: number }[];
/** The largest `E + gain` (dB) of the mode spans, at least 0. */
export declare function maxModeLevel(
  modes: { effort: number; effortEnd: number; gain?: number }[]
): number;

// Level and loudness measures.
/** RMS in dB re full scale of `samples[from..to)`; -200 for silence. */
export declare function levelDb(
  samples: ArrayLike<number>,
  from?: number,
  to?: number
): number;
/** Level of 1-5 kHz minus level of 50 Hz-1 kHz (dB). */
export declare function alphaRatio(
  samples: ArrayLike<number>,
  sampleRate: number,
  from?: number,
  to?: number
): number;
/** Frames below this share of the loud frames' level have no signal. */
export declare const SIGNAL_SHARE: number;
/** Share of the loud frames' level that voicedShare judges (0.3). */
export declare const VOICED_SHARE_SIGNAL: number;
/** A frame with a YIN aperiodicity below this (0.2) is voiced. */
export declare const VOICED_SHARE_APERIODICITY: number;
/**
 * YIN aperiodicity of the 30 ms frames (hop 10 ms) with signal: those
 * above `share` (default SIGNAL_SHARE) of the 95th percentile of the frame
 * levels. Near 0 periodic, near 1 noise.
 */
export declare function frameAperiodicities(
  samples: ArrayLike<number>,
  sampleRate: number,
  share?: number
): number[];
/** Share 0 … 1 of the loud frames that are voiced; 0 without signal. */
export declare function voicedShare(
  samples: ArrayLike<number>,
  sampleRate: number
): number;
/** Level above 2.5 kHz minus level of 50 Hz-1 kHz (dB). */
export declare function energyRatio(
  samples: ArrayLike<number>,
  sampleRate: number,
  from?: number,
  to?: number
): number;
/** Power-weighted mean frequency (Hz) above 50 Hz; 0 for silence. */
export declare function centreOfGravity(
  samples: ArrayLike<number>,
  sampleRate: number,
  from?: number,
  to?: number
): number;
/**
 * Cepstral peak prominence (dB) of the voiced 40 ms Hann frames: the
 * cepstral peak between 1/300 and 1/60 s above the regression line, the
 * median over the frames (issue 54).
 */
export declare function cpp(
  samples: ArrayLike<number>,
  sampleRate: number
): number;
/** Settings of cpp() and the glottal pulse measures. */
export declare const PHONATION_ANALYSIS: Readonly<Record<string, number>>;
/** Runs of glottal periods (s) of the voiced stretches; `start` in s. */
export declare function glottalPeriods(
  samples: ArrayLike<number>,
  sampleRate: number
): { start: number; periods: number[] }[];
/**
 * Jitter (%): mean absolute difference of neighbouring periods over the
 * mean period, of the periods that start within `span` (s).
 */
export declare function jitterPercent(
  samples: ArrayLike<number>,
  sampleRate: number,
  span?: { start?: number; end?: number }
): number;
/** Median f0 (Hz) of the glottal periods within `span` (s); 0 for none. */
export declare function pulseF0(
  samples: ArrayLike<number>,
  sampleRate: number,
  span?: { start?: number; end?: number }
): number;
/** Median pitch-synchronous H1-H2 (dB) over windows of 4 periods. */
export declare function pulseH1H2(
  samples: ArrayLike<number>,
  sampleRate: number
): number;
/** The two K-weighting biquads `[b0, b1, b2, a1, a2]` of BS.1770. */
export declare function kWeighting(sampleRate: number): number[][];
/** Integrated loudness (LUFS) after ITU-R BS.1770; -Infinity when silent. */
export declare function integratedLoudness(
  samples: ArrayLike<number>,
  sampleRate: number
): number;
/** Scale to a loudness target (LUFS), never above a peak (default 0.98). */
export declare function normalizeLoudness(
  samples: Float32Array,
  sampleRate: number,
  target: number,
  options?: { peak?: number }
): { samples: Float32Array; gainDb: number; loudness: number };

// High-level API
export declare function synthesize(
  text: string,
  options?: SynthesizeOptions
): SynthesisResult;
export declare function synthesizeAsync(
  text: string,
  options?: SynthesizeOptions & { chunkSize?: number }
): Promise<SynthesisResult>;
export declare function synthesizeStream(
  text: string,
  options?: SynthesizeOptions & { chunkSize?: number }
): AsyncGenerator<Float32Array>;
export declare function prepareUtterance(
  text: string,
  options?: SynthesizeOptions
): Transcription & {
  head: HeadConfig;
  plan: Plan;
  timeline: Timeline;
  renderOptions: RenderOptions;
};
export declare function getAudioTier(
  tier: string | number | undefined | null
): AudioTier | null;

// Text to IPA
export declare const LANGUAGES: Readonly<Record<LanguageCode, Language>>;
export declare function textToIpa(
  text: string,
  options?: {
    /** A language, or a regional tag such as 'en-GB' that picks the accent. */
    lang?: 'auto' | LanguageCode | AccentCode | string;
    /**
     * Accent of the language: a code of ACCENTS, {code, strength} or a
     * definition. An unknown code of the language throws a RangeError; a
     * code of another language is ignored.
     */
    accent?: AccentOption;
    /** Strength of the accent when the option has none, 0 to 1 (default 1). */
    accentLevel?: number;
    /**
     * Speak English function words in their weak, unstressed form inside a
     * phrase (`a cup of tea for you` ə ˈkʌp əv ˈti fɚ ju). Default true.
     */
    weakForms?: boolean;
    /**
     * Pronunciations for this call only, per language: IPA for en, ru and
     * hi, toned pinyin (one syllable per character) for zh. They win over
     * `addLexicon` and the shipped lexicons (`source: 'user'`). An entry
     * that cannot be read throws a TypeError naming the word.
     */
    lexicon?: CallLexicon;
    /** Speech markup: SSML is read unless false; true reads inline tags. */
    markup?: boolean;
  }
): Transcription;

// Pronunciation lexicons
/** Languages with a lexicon. */
export type LexiconLanguage = LanguageCode;
/** Plain user entries: a pronunciation, or variants with the default first. */
export type LexiconEntries = Record<string, string | string[]>;
/** A front-coded lexicon container (see src/g2p/vslex.js). */
export interface VslexContainer {
  format: 'vslex';
  version: 1;
  lang: string;
  count: number;
  blockSize: number;
  alphabet: string;
  symbols: string;
  values: string[];
  first: string[];
  blocks: string[];
}
/** The JSON written by `build-lexicon.mjs --full` and `convert`. */
export interface FullLexicon {
  format: 'lexicon';
  version: 1;
  lang: string;
  count: number;
  words: Record<string, string[]>;
}
export type LexiconData = VslexContainer | FullLexicon | LexiconEntries;
export type CallLexicon = Partial<Record<LexiconLanguage, LexiconData>>;
export interface Lexicon {
  size: number;
  has(word: string): boolean;
  /** Every pronunciation of the word, the default first, or null. */
  lookup(word: string): string[] | null;
  words(): Iterator<string>;
}
export declare function openLexicon(data: LexiconData): Lexicon;
/**
 * The shipped lexicon: part `words` (en, hi), `forms` and `stems` (ru:
 * the stressed vowel of whole forms and of stems, issue 48; `stress` is
 * `forms`) or `phrases` (zh); null for an unknown language or part.
 */
export declare function lexiconFor(
  lang: LexiconLanguage | string,
  part?: string
): Lexicon | null;
/** Add a user lexicon; returns the number of words added. */
export declare function addLexicon(
  lang: LexiconLanguage,
  entries: LexiconData
): number;
export declare function clearLexicons(): void;
/**
 * Every known pronunciation (IPA), user lexicons first. English words that
 * the morphology derives from known words are not in the shipped lexicon
 * and give [] here (`conditioners`), though `textToIpa` reads them.
 */
export declare function pronunciations(
  lang: LexiconLanguage,
  word: string
): string[];
export declare function lexiconWords(lang: LexiconLanguage): Generator<string>;
/** Every lexicon word with exactly this IPA (derived words are not listed). */
export declare function spellingsOf(
  lang: LexiconLanguage,
  ipa: string
): string[];
/** Number of words in the shipped English lexicon. */
export declare function englishDictionarySize(): number;
export declare function detectLanguage(text: string): LanguageCode;
export declare function scriptLanguage(text: string): LanguageCode | null;
export declare function parseIpa(text: string): {
  tokens: object[];
  unknown: string[];
  /** Mode spans of the ExtIPA/VoQS marks and `ˈˈ`. */
  modes: ModeSpan[];
};
export declare function formatIpa(tokens: object[], modes?: ModeSpan[]): string;
export declare function getPhoneme(symbol: string): object | undefined;
export declare function listSymbols(): string[];
export declare const VOWELS: Readonly<Record<string, object>>;
export declare const CONSONANTS: Readonly<Record<string, object>>;

// Articulation
export declare const CONTROL_RATE: number;
/** Time constant (s) of every channel of a plan. @deprecated Use ARTICULATORS. */
export declare const CHANNELS: Readonly<Record<string, number>>;
/** Dynamics of one articulation channel (seconds). */
export interface Articulator {
  /** Time constant of each of the DYNAMICS_ORDER one-pole filters. */
  timeConstant: number;
  /** The input at time t is the target active at t + lead. */
  lead: number;
  /** Bounds of the time constant for the fit. */
  min: number;
  max: number;
  /** Bounds of the lead for the fit. */
  leadMin: number;
  leadMax: number;
}
export declare const ARTICULATORS: Readonly<
  Record<string, Readonly<Articulator>>
>;
/** Lead of the lips before a rounded sound, seconds. */
export declare const ROUNDING_LEAD: number;
/** Lead of the velum before a nasal sound, seconds. */
export declare const VELUM_LEAD: number;
/** Number of cascaded one-pole filters per articulator (2 to 6). */
export declare const DYNAMICS_ORDER: number;
/**
 * How much consonants keep their own tongue-body position against the
 * line between the neighbouring vowels: `r * own + (1 - r) * line`.
 */
export declare const COARTICULATION_RESISTANCE: Readonly<{
  levels: Readonly<Record<'high' | 'medium' | 'low' | 'none', number>>;
  phones: Readonly<Record<string, string>>;
  manners: Readonly<Record<string, string>>;
  places: Readonly<Record<string, string>>;
  own: Readonly<Record<string, { height: number; backness: number }>>;
}>;
/** One target of an articulation channel; times in seconds. */
export interface ChannelTarget {
  value: number;
  start: number;
  end: number;
  /** 1 = own target, 0 = free (follows the line between own targets). */
  strength: number;
}
/** Inherent and minimum duration of a sound in milliseconds. */
export interface DurationEntry {
  inherent: number;
  minimum: number;
}
/** Duration table of one language (issue 39). */
export interface DurationTable {
  /** Per class: open, mid, close, reduced, diphthong, nasal, … */
  classes: Readonly<Record<string, DurationEntry>>;
  /** Per IPA symbol; wins over the class. */
  symbols: Readonly<Record<string, DurationEntry>>;
  /** Factors by rule name; null switches a rule off. */
  rules: Readonly<Record<string, number | null>>;
  /** Weight of the main vowel of a diphthong against 1 for the others. */
  diphthongMain: number;
  /** Factors of the closure and frication of an affricate. */
  affricate: Readonly<{ closure: number; frication: number }>;
}
/** One rule of the duration model of Klatt (1979). */
export interface DurationRule {
  name: string;
  /** Default factor (ms for `scope: 'add'`); null = off by default. */
  factor: number | null;
  /** What the factor scales (default 'percent'). */
  scope?: 'percent' | 'minimum' | 'total' | 'add';
  /** Power of the factor in a context (e.g. syllables in the word). */
  exponent?(features: DurationFeatures): number;
  /** Weighted 0.7 + 0.3 f outside a phrase-final syllable. */
  postvocalic?: boolean;
  /** Divided by stressLengthening / 1.35. */
  stress?: boolean;
  /** Only the first applying rule of a group counts. */
  group?: string;
  applies(token: object, features: DurationFeatures): boolean;
}
/** Context of one token for the duration rules. */
export interface DurationFeatures {
  stress: 0 | 1 | 2;
  emphasis: boolean;
  /** Boundary class after the syllable ('period', 'comma', …) or null. */
  phraseFinal: string | null;
  wordFinalSyllable: boolean;
  wordInitialSyllable: boolean;
  syllablesInWord: number;
  wordInitial: boolean;
  syllableOnset: boolean;
  syllableCoda: boolean;
  pretonic: boolean;
  /** Class of the previous and the next sound in the word, or null. */
  previous: string | null;
  next: string | null;
  /** Tone 1 to 5 (5 = neutral) in tonal languages, 0 otherwise. */
  tone: number;
  /** Tone 5 without stress mark: the neutral tone. */
  neutral: boolean;
  afterAspirated: boolean;
  nucleusSize: number;
  nucleusMain: boolean;
  /** Symbols of the vowels of the nucleus, e.g. 'aɪ'. */
  nucleusSymbol: string | null;
}
export interface DurationOptions {
  speechRate?: number;
  stressLengthening?: number;
  finalLengthening?: number;
}
/** Exponent of the speech rate on the minimum duration (0.5). */
export declare const RATE_MINIMUM: number;
/** Exponent of the speech rate on the stretchable part (1.2). */
export declare const RATE_STRETCH: number;
/** Exponent of the speech rate on pauses of strength 2 and more (1.5). */
export declare const RATE_PAUSE: number;
/** Default factor of the neutral tone on the whole vowel (0.6). */
export declare const NEUTRAL_DURATION: number;
export declare const DURATION_RULES: readonly DurationRule[];
/** Tables of en, ru, hi, zh and default (English). */
export declare const DURATION_TABLES: Readonly<
  Record<'en' | 'ru' | 'hi' | 'zh' | 'default', DurationTable>
>;
/** Table of a language code (`en-US` finds `en`), `default` otherwise. */
export declare function durationTable(language?: string): DurationTable;
export declare function durationFeatures(
  tokens: object[],
  index: number,
  options?: { language?: string }
): DurationFeatures | null;
/** (minimum + (inherent - minimum) * percent / 100) / rate, in seconds. */
export declare function durationFormula(values: {
  inherent: number;
  minimum: number;
  percent: number;
  speechRate?: number;
}): number;
export declare function applyingRules(
  token: object,
  features: DurationFeatures,
  table?: DurationTable,
  options?: DurationOptions
): { rule: DurationRule; factor: number }[];
/** Inherent and minimum (ms) of each part of a token. */
export declare function phonemeDurations(
  token: object,
  features: DurationFeatures,
  table?: DurationTable
): DurationEntry[];
/** Seconds per part (one, or closure and frication of an affricate). */
export declare function segmentParts(
  token: object,
  features: DurationFeatures,
  table?: DurationTable,
  options?: DurationOptions
): number[];
/** Duration of a token in seconds. */
export declare function segmentDuration(
  token: object,
  features: DurationFeatures,
  table?: DurationTable,
  options?: DurationOptions
): number;
/** Shortest duration of a token at the speech rate, in seconds. */
export declare function minimumDuration(
  token: object,
  features: DurationFeatures,
  table?: DurationTable,
  options?: DurationOptions
): number;
/** Pause in seconds: strength 2 and more shrink with speechRate ** 1.5. */
export declare function scalePause(
  base: number,
  strength: number,
  speechRate?: number
): number;
export declare const TRACT_SECTIONS: number;
export declare function planUtterance(
  ipa: string | object[],
  options?: {
    physics?: 'classic' | 'continuous';
    head?: HeadConfig;
    articulationOffsets?: ArticulationOffsets;
    language?: string;
    frameRate?: number;
    /** Measured duration of every token in seconds (null keeps the plan's). */
    durations?: (number | null)[];
    /** Duration table (an entry of DURATION_TABLES) instead of the language's. */
    durationTable?: DurationTable;
    /** Prosody factors, duration language (`tunes`) and head offsets of an accent. */
    accent?: Pick<AccentSettings, 'prosody' | 'articulation'>;
    /** Overrides of ARTICULATORS entries, e.g. { velum: { lead: 0.1 } }. */
    articulators?: Record<string, Partial<Articulator>>;
    /** Values of the levels of COARTICULATION_RESISTANCE. */
    resistance?: Partial<Record<'high' | 'medium' | 'low' | 'none', number>>;
    /** Mode spans (IPA word indexes) instead of those of the IPA marks. */
    modes?: ModeSpan<PartialMode>[];
  }
): Plan;
export declare function channelTargets(
  segments: object[],
  name: string,
  options?: {
    resistance?: Partial<Record<'high' | 'medium' | 'low' | 'none', number>>;
  }
): ChannelTarget[];
export declare function approachTargets(
  targets: ChannelTarget[],
  timeConstant: number,
  frameRate: number,
  order?: number,
  options?: {
    lead?: number;
    limited?: boolean;
    frameCount?: number;
    fallback?: number;
  }
): Float32Array;
export {
  approachTargets as approachToneTargets,
  NEUTRAL_LEVELS,
  TONE_RATES,
  neutralLevel,
  toneCurve,
  toneIntervals,
} from './articulation/tone-model.js';
export type { ToneInterval, ToneState } from './articulation/tone-model.js';
export declare function sampleState(
  plan: Plan,
  time: number,
  target?: Record<string, number>
): Record<string, number>;
/**
 * Free articulator channels of a plan (issue 40). Left out, each takes the
 * value the other channels imply, which gives the shape of the vowel and
 * consonant channels alone.
 */
export interface ArticulatorChannels {
  /** Gap between the incisors (cm), 0.1 to 1.8; time constant 0.02 s. */
  jaw?: number;
  /**
   * Lips pushed forward (cm), -0.3 to 1.2, by default LIP_PROTRUSION times
   * the rounding; time constant 0.02 s.
   */
  lipProtrusion?: number;
  /**
   * Larynx above its place in the vowel (cm, negative lowered), -1.5 to
   * 1.5; time constant 0.04 s.
   */
  larynxHeight?: number;
  /**
   * Tongue root, -1 pulled back (narrower pharynx) to +1 pushed forward;
   * time constant 0.03 s.
   */
  tongueRoot?: number;
}
/** Lip protrusion (cm) of a fully rounded vowel. */
export declare const LIP_PROTRUSION: number;
/**
 * Resample sections of unequal `lengths` (cm) into `sections` equal ones,
 * keeping the volume of every stretch of the tract.
 */
export declare function stretchSections(
  areas: ArrayLike<number>,
  lengths: ArrayLike<number>,
  sections?: number
): { areas: Float64Array; length: number };
export declare function tractShape(
  state: Record<string, number> & ArticulatorChannels,
  head: HeadConfig,
  options?: {
    sections?: number;
    teeth?: boolean;
    /** Vowel table in place of the tube model's (see VOWEL_CORRECTIONS). */
    vowelCorrections?: Record<string, number[]>;
  }
): {
  areas: Float64Array;
  length: number;
  velumArea: number;
  velumIndex: number;
  frication: {
    position: number;
    gain: number;
    sibilance: number;
    /** How much the jet is aimed at the incisors (0..1). */
    obstacle: number;
  };
  glottis: Record<string, number>;
  /** Incisors; null with `teeth: false`. */
  teeth: Teeth | null;
  /**
   * Lateral channel (0..1): the tongue blocks the middle of the tract at
   * the constriction and the air passes beside it (2D solver only).
   */
  lateral: number;
};
export declare function noseShape(
  head: HeadConfig,
  sections?: number
): { areas: Float64Array; length: number };

// Anatomy (issue 5): teeth, tongue, hard and soft palate, piriform fossae.
export interface RenderOptions {
  /** `false` leaves out the incisors. */
  teeth?: boolean;
  /** `false` leaves out the piriform fossae (both solvers). */
  piriform?: boolean;
  /** `false` leaves out the vallecula (3D FDTD). */
  vallecula?: boolean;
}

export interface RenderOptions {
  microphone?: MicrophoneOptions;
  room?: RoomPreset | RoomSpec | null;
  enclosure?: EnclosureOptions | null;
}
export interface SynthesizeOptions {
  /** `false` leaves out the incisors. */
  teeth?: boolean;
  /** `false` leaves out the piriform fossae (both solvers). */
  piriform?: boolean;
  /** `false` leaves out the vallecula (3D FDTD). */
  vallecula?: boolean;
  microphone?: MicrophoneOptions;
  room?: RoomPreset | RoomSpec | null;
  enclosure?: EnclosureOptions | null;
}

// Linguistics: text normalisation, accents, prosody, syllables, timeline
export declare const VERBALIZERS: Readonly<Record<CoreLanguage, object>>;
export declare function normalizeText(
  text: string,
  options: { lang: string; wordLanguage: (word: string) => string }
): object[];
export interface AccentEntry {
  code: AccentCode;
  name: string;
  native: string;
  kind: 'standard' | 'regional' | 'foreign';
}
/** Languages with accent profiles, the default accent first. */
export declare const ACCENTS: Readonly<
  Record<CoreLanguage, readonly AccentEntry[]>
>;
export {
  ACCENT_FORMAT,
  ACCENT_VERSION,
  MAX_ACCENT_RULES,
  accentSettings,
  applyAccent,
  explainAccent,
  foreignAccent,
  getAccent,
  loadAccent,
} from './accent/index.js';
export type {
  AccentDefinition,
  AccentOption,
  AccentRule,
  AccentSettings,
} from './accent/index.js';
/** The first-language profiles of the foreign accents. */
export declare const ACCENT_PROFILES: Readonly<Record<CoreLanguage, object>>;
/** The accent code for a language, or null when it has no accents. */
export declare function resolveAccent(
  lang: string,
  accent?: string | null
): AccentCode | null;
/** Adapt a General American transcription to another accent. */
export declare function adaptEnglishWord(
  ipa: string,
  spelling: string,
  accent: AccentCode | string
): string;
export declare function isNonRhotic(accent: AccentCode | string): boolean;
/** Kind of an English function word in `WEAK_FORMS`. */
export type FunctionWordKind =
  | 'article'
  | 'conjunction'
  | 'preposition'
  | 'auxiliary'
  | 'pronoun';
/** Weak (General American) form of every English function word. */
export declare const WEAK_FORMS: Readonly<
  Record<string, Readonly<{ kind: FunctionWordKind; weak: string }>>
>;
/** Where the stress of a Russian word comes from. */
export type RussianStressSource =
  | 'user'
  | 'dictionary'
  | 'morphology'
  | 'rules';
/** The words around a word in its clause, lower case, `before` nearest first. */
export interface RussianStressContext {
  before?: string[];
  after?: string[];
}
/**
 * The stress of a Russian word (issue 48), in this order: a typed mark
 * (`+` before the vowel or U+0301 after it), a typed `ё`, a homograph chosen
 * by the context (`RUSSIAN_HOMOGRAPHS`), a whole form (lexicon part
 * `forms`, also with one `е` read as `ё` when exactly one such spelling is
 * known), the longer of a stem (part `stems`) with an ending of
 * `RUSSIAN_ENDINGS` and such a stem with `ё`, and the guess of
 * `guessRussianStress()`. `letters` has the restored `ё`;
 * `stress` is the index of the stressed vowel.
 */
export declare function findRussianStress(
  word: string,
  context?: RussianStressContext
): {
  letters: string;
  stress: number;
  vowels: number;
  source: RussianStressSource;
};
/**
 * Guess the stressed vowel (index) of a lower-case Russian word from the
 * word endings of the lexicon; without a match the vowel before the last.
 */
export declare function guessRussianStress(
  word: string,
  vowels?: number
): number;
/** The endings split off a Russian word to find its stem. */
export declare const RUSSIAN_ENDINGS: readonly string[];
/** Words before a homograph that make it genitive singular. */
export declare const GENITIVE_BEFORE: string;
/** Words before a homograph that make it nominative plural. */
export declare const PLURAL_BEFORE: string;
/**
 * Russian homographs: rows `[forms, kind, cues]`, `forms` the
 * `default/other` pairs (`з+амок/зам+ок`), `kind` how `cues` choose the
 * other form.
 */
export declare const RUSSIAN_HOMOGRAPHS: readonly (readonly [
  readonly string[],
  'near' | 'before' | 'after' | 'infinitive' | 'case',
  string,
])[];
/** Whether a lower-case spelling (`е` for `ё`) is a Russian homograph. */
export declare function isRussianHomograph(spelling: string): boolean;
/** The marked form of a homograph in its context, or undefined. */
export declare function russianHomograph(
  spelling: string,
  context?: RussianStressContext
): string | undefined;
export declare const BOUNDARIES: Readonly<Record<string, object>>;
export declare const CONTOURS: Readonly<Record<string, object>>;
export declare function boundaryOf(pause: object | null | undefined): string;
export declare function pauseDuration(pause: object): number;
export declare function intonationPhrases(segments: object[]): object[];
/** Name of a tune: the generic names and the Russian IK1 to IK7. */
export type TuneName =
  | 'statement'
  | 'wh'
  | 'yesno'
  | 'echo'
  | 'continuation'
  | 'alt-rise'
  | 'tag-ask'
  | 'tag-confirm'
  | 'exclamation'
  | 'command'
  | 'parenthesis'
  | 'call'
  | 'IK1'
  | 'IK2'
  | 'IK3'
  | 'IK4'
  | 'IK5'
  | 'IK6'
  | 'IK7';
/** Intonation tunes per language (issue 51), in semitones at `pitchRange` 3. */
export declare const TUNES: Readonly<{
  en: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  ru: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  hi: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  zh: Readonly<Record<string, Readonly<Record<string, number>>>>;
}>;
/** Focus per language: pitch, duration and gain of the focus, compression after it. */
export declare const FOCUS: Readonly<
  Record<'en' | 'ru' | 'hi' | 'zh', Readonly<Record<string, number | boolean>>>
>;
/** Approach rate (per second) of the intonation targets. */
export declare const INTONATION_RATE: number;
/** Every tune name of `TUNES.en` and `TUNES.ru`. */
export declare const TUNE_NAMES: readonly TuneName[];
/** The intonation language of a language tag: 'en', 'ru', 'hi' or 'zh'. */
export declare function intonationLanguage(
  language?: string | null
): 'en' | 'ru' | 'hi' | 'zh';
/** The generic tune name of phrase `index` from its punctuation. */
export declare function phraseTuneName(
  phrases: object[],
  index: number,
  language?: string
): TuneName;
/** Intonation phrases with tune, focus, syllables and nucleus. */
export declare function analyzeIntonation(
  segments: object[],
  language?: string
): object[];
/** Conjunctions before which a long stretch is broken with `|`. */
export declare const PHRASE_CONJUNCTIONS: Readonly<
  Record<string, readonly string[]>
>;
/** Conjunction of alternative questions per language (`or`, `или`, `या`, `还是`). */
export declare const ALTERNATIVE_CONJUNCTIONS: Readonly<Record<string, string>>;
/** English auxiliaries that open a yes/no question. */
export declare const ENGLISH_AUXILIARIES: readonly string[];
/** A stretch longer than this many syllables gets a `|` break. */
export declare const MAX_PHRASE_SYLLABLES: number;
/** Each side of a `|` break keeps at least this many syllables. */
export declare const MIN_PHRASE_SYLLABLES: number;
/** The auxiliary of an English word (`aren't` gives `are`), or null. */
export declare function englishAuxiliary(word: string): string | null;
/** Marks sentence types, tunes and phrase breaks on g2p items (in place). */
export declare function markPhrasing(items: object[]): void;
/** Mandarin question words: a question with one of them falls. */
export declare const ZH_WH_WORDS: readonly string[];
export declare function sonority(token: object): number;
export declare function syllabifyTokens(
  tokens: object[],
  options?: { language?: string }
): object[][];
export declare function syllableIpa(tokens: object[]): string;
/** Syllables (as IPA) of each word of an IPA string. */
export declare function syllabifyIpa(
  ipa: string,
  options?: { language?: string }
): string[][];
export declare function syllableSpans(
  word: string,
  syllables: { onset: number; coda: number; size: number }[],
  options?: { exactOnly?: boolean }
): { start: number; end: number }[] | null;
export declare function hindiAksharas(word: string): object[];
export declare function utteranceTimeline(
  plan: Plan,
  options?: { words?: Word[]; ipa?: string; language?: string }
): Timeline;
/** Indices of the word and syllable spoken at `time`, null in a pause. */
export declare function timelineAt(
  timeline: Timeline | null | undefined,
  time: number
): { word: number; syllable: number } | null;
export {
  embedWavHead,
  readWavHead,
  estimateHead,
} from './analysis/head-recovery.js';
