import type { AccentCode, HeadConfig, ModeSpan } from './index.js';
import type { Solver } from './api-acoustics.js';
import type { ArticulationOffsets } from './session/voice-session.js';

// Listening: microphone position, room reverb and the box around the head
/**
 * Microphone relative to the lips: distance in cm (3 by default), azimuth
 * in degrees (0 = ahead, 90 = the speaker's left), elevation in degrees
 * (positive = up). `compensate` keeps the loudness of the 3 cm reference.
 */
export interface MicrophoneOptions {
  distance?: number;
  azimuth?: number;
  elevation?: number;
  compensate?: boolean;
}
export type RoomPreset =
  | 'anechoic'
  | 'studio'
  | 'small-room'
  | 'office'
  | 'bathroom'
  | 'classroom'
  | 'hall'
  | 'cathedral';
/**
 * Shoebox room in metres with `rt60` (s) or uniform wall `absorption`
 * (0..1) and the mouth position from a floor corner (m).
 */
export interface RoomSpec {
  width: number;
  height: number;
  depth: number;
  rt60?: number;
  absorption?: number;
  headPosition?: [number, number, number];
}
export interface ResolvedRoom {
  width: number;
  height: number;
  depth: number;
  absorption: number;
  rt60: number;
  headPosition: [number, number, number];
}
/**
 * Box of air around the head in cm (width x, height y, depth z), wall
 * absorption 0..1 (0.2 by default) and an optional centre in head
 * coordinates (the centre of the head by default). The 3D FDTD solver
 * simulates it; the waveguide approximates it with a room.
 */
export interface EnclosureOptions {
  width: number;
  height: number;
  depth: number;
  absorption?: number;
  center?: [number, number, number];
}
export interface ResolvedEnclosure {
  width: number;
  height: number;
  depth: number;
  absorption: number;
  center: [number, number, number] | null;
}
export interface EnclosureBounds {
  low: number[];
  high: number[];
  lips: number[];
  absorption: number;
}

export declare const MICROPHONE_REFERENCE: number;
export declare const MAX_RADIATION_RADIUS: number;
export declare const MAX_ENCLOSURE_CELLS: number;
/** Preset rooms; 'anechoic' is null (no room). */
export declare const ROOM_PRESETS: Readonly<
  Record<RoomPreset, Readonly<RoomSpec> | null>
>;
export declare function resolveMicrophone(
  microphone: MicrophoneOptions | null | undefined
): Required<MicrophoneOptions> | null;
export declare function microphoneDirection(microphone: {
  azimuth: number;
  elevation: number;
}): [number, number, number];
export declare function microphonePosition(
  microphone: MicrophoneOptions | null | undefined,
  lips: ArrayLike<number>
): [number, number, number];
export declare function resolveRoom(
  room: RoomPreset | RoomSpec | null | undefined
): ResolvedRoom | null;
/** Eyring reverberation time (s) of a room with uniform absorption. */
export declare function reverberationTime(room: {
  width: number;
  height: number;
  depth: number;
  absorption: number;
}): number;
/** Image sources and a feedback delay network for one microphone. */
export declare class Room {
  constructor(
    room: Exclude<RoomPreset, 'anechoic'> | RoomSpec,
    options?: { sampleRate?: number; direction?: number[]; distance?: number }
  );
  readonly room: ResolvedRoom;
  readonly sampleRate: number;
  /** Seconds of reverberation worth rendering after the voice stops. */
  readonly tail: number;
  process(input: number): number;
  reset(): void;
}
export declare function roomImpulseResponse(
  room: Exclude<RoomPreset, 'anechoic'> | RoomSpec,
  options?: {
    sampleRate?: number;
    direction?: number[];
    distance?: number;
    seconds?: number;
  }
): Float32Array;
export declare function resolveEnclosure(
  enclosure: EnclosureOptions | null | undefined | false
): ResolvedEnclosure | null;
export declare function enclosureBounds(
  head: HeadConfig,
  enclosure: EnclosureOptions | null | undefined
): EnclosureBounds | null;
/** buildVoxelModel options for render options (to build or cache a model). */
export declare function voxelModelOptions(options?: {
  dx?: number;
  /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
  openingDetail?: 1 | 5 | 10;
  microphone?: MicrophoneOptions;
  enclosure?: EnclosureOptions | null;
  piriform?: boolean;
  vallecula?: boolean;
}): {
  dx: number;
  /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
  openingDetail?: 1 | 5 | 10;
  radiationRadius?: number;
  enclosure?: ResolvedEnclosure;
  piriform?: false;
  vallecula?: false;
};
/** Listening chain after a solver, or null for the default output. */
export declare function createListener(options: {
  microphone?: MicrophoneOptions;
  room?: RoomPreset | RoomSpec | null;
  enclosure?: EnclosureBounds | null;
  solver: Solver;
  sampleRate: number;
}): { process(value: number): number; tail: number } | null;

// Voice presets and matching (issue 5)
export type HeadPresetName =
  | 'any'
  | 'male'
  | 'female'
  | 'child'
  | 'child5'
  | 'teenMale'
  | 'teenFemale'
  | 'elderlyMale'
  | 'elderlyFemale'
  | 'bass'
  | 'baritone'
  | 'tenor'
  | 'alto'
  | 'mezzo'
  | 'soprano'
  | 'californiaMale'
  | 'californiaFemale'
  | 'californiaBoy'
  | 'californiaGirl'
  | 'animeSpark'
  | 'animeHero'
  | 'noirNarrator';
export interface HeadPreset {
  label: string;
  /** The preset a derived speaker type starts from (issue 41). */
  base?: 'male' | 'female' | 'child';
  /** `[small, large, spread]` per parameter (pitch spread in semitones). */
  ranges: Readonly<Record<string, readonly [number, number, number]>>;
}
export declare const HEAD_PRESETS: Readonly<
  Record<Exclude<HeadPresetName, 'any'>, HeadPreset>
>;
export declare const HEAD_PRESET_NAMES: readonly HeadPresetName[];
/** The head of a preset at a relative size (0 smallest, 1 largest). */
export declare function presetHeadConfig(
  name: Exclude<HeadPresetName, 'any'>,
  size?: number
): HeadConfig;

// Voice files (issue 41)
/** A voice file: a preset plus the head values that differ from it. */
export interface VoiceFile {
  format: 'voice-simulator/voice';
  version: number;
  name?: string;
  description?: string;
  preset?: Exclude<HeadPresetName, 'any'>;
  /** Accent the voice speaks with; an accent option wins over it. */
  accent?: AccentCode | { code: AccentCode; strength?: number };
  articulationOffsets?: ArticulationOffsets;
  anatomy?: HeadConfig;
  folds?: HeadConfig;
  breathing?: HeadConfig;
  articulation?: HeadConfig;
  expression?: HeadConfig;
  microphone?: HeadConfig;
}
export interface Voice {
  name: string | null;
  description: string | null;
  preset: Exclude<HeadPresetName, 'any'> | null;
  accent: AccentCode | { code: AccentCode; strength: number } | null;
  /** Complete: the values the file leaves out come from the preset or the defaults. */
  head: HeadConfig;
  articulationOffsets?: ArticulationOffsets;
  /** The problems clamped or skipped by a lenient load. */
  warnings: string[];
}
export declare const VOICE_FORMAT: 'voice-simulator/voice';
export declare const VOICE_VERSION: number;
/** Old parameter names and the names that replaced them. */
export declare const RENAMED_KEYS: Readonly<Record<string, string>>;
/**
 * Read a voice file (object or JSON text), a flat head object or a
 * `key=value&...` fragment. Strict (default) throws one Error with one
 * line per problem (also in `error.problems`).
 */
export declare function loadVoice(
  input: VoiceFile | HeadConfig | string,
  options?: { strict?: boolean }
): Voice;
/** A voice file object: only the values that differ from the preset, or all with `full`. */
export declare function saveVoice(
  voice:
    | (Partial<
        Pick<
          Voice,
          'name' | 'description' | 'preset' | 'accent' | 'articulationOffsets'
        >
      > & {
        head: HeadConfig;
      })
    | HeadConfig,
  options?: { full?: boolean }
): VoiceFile;
/** JSON Schema (draft 2020-12) of a voice file (schemas/voice.schema.json). */
export declare function voiceSchema(): Record<string, unknown>;
export interface VoiceFeatures {
  duration: number;
  /** Seconds above the silence threshold. */
  activeDuration: number;
  voicedDuration: number;
  /** Median f0 (Hz). */
  f0: number;
  f0Low: number;
  f0High: number;
  /** 5-95 % f0 range in semitones. */
  f0Range: number;
  /**
   * Median F1-F4 (Hz). Always four entries; unavailable formants and
   * formants beyond an explicit `formantCount` are 0.
   */
  formants: number[];
  formantSpacing: number;
  /** Vocal tract length (cm) from the formant spacing. */
  vocalTractLength: number;
  /** First minus second harmonic level (dB). */
  h1h2: number;
  /**
   * Harmonics-to-noise ratio (dB, at most 30) above 400 Hz, from the
   * aperiodicity of pitch-straightened frames at the best fractional lag;
   * the upper quartile over the voiced frames.
   */
  hnr: number;
  syllableRate: number;
}
export declare function analyzeVoice(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: {
    maxDuration?: number;
    analysisRate?: number;
    order?: number;
    /**
     * Maximum formants returned (default 4, subject to the analysis band).
     * Tract length uses frames with F1-F3 valid; F4 is excluded.
     */
    formantCount?: number;
  }
): VoiceFeatures;
export interface VoiceMatchOptions {
  /** Retain supplied geometry where speech offers no estimate. */
  initialHead?: Partial<HeadConfig>;
  /** Optional synthesis tier for each candidate. 3D tiers can be slow. */
  renderTier?: string | number;
  /** Restrict the nearest-preset label to one preset. */
  preset?: HeadPresetName;
  /** Rounds of ten renders (default 4, at most 12). */
  iterations?: number;
  /** What the recording says; the renders then say the same words. */
  transcript?: string;
  lang?: string;
  /** Seconds of the recording analysed (default 30). */
  maxDuration?: number;
}
export interface VoiceMatch {
  head: HeadConfig;
  preset: Exclude<HeadPresetName, 'any'>;
  features: VoiceFeatures;
  rendered: VoiceFeatures;
  distance: number;
}
export interface VoiceMatchStep {
  step: number;
  total: number;
  head: HeadConfig;
  distance: number;
}
/** Sentence rendered when the recording has no transcript. */
export declare const MATCH_TEXT: string;
export declare function featureDistance(
  target: VoiceFeatures,
  candidate: VoiceFeatures,
  options?: { transcript?: string }
): number;
export declare function matchVoice(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: VoiceMatchOptions
): VoiceMatch;
export declare function matchVoiceSteps(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: VoiceMatchOptions
): Generator<VoiceMatchStep, VoiceMatch, void>;
// Objective speech metrics and recording comparison
/** Absolute floor under powers before taking logarithms (1e-10). */
export declare const EPSILON: number;
/**
 * Dynamic range (dB, 60) kept below the strongest bin power or mel filter
 * energy of a signal before a logarithm; weaker values are raised to it.
 */
export declare const DYNAMIC_RANGE_DB: number;
/** max(EPSILON, 10^(-range / 10) * the largest value of all frames). */
export declare function powerFloor(
  frames: ArrayLike<number>[],
  range?: number
): number;
export declare const METRIC_DEFAULTS: Readonly<{
  sampleRate: 16000;
  /** Hann window (s). */
  window: number;
  /** Frame step (s). */
  hop: number;
  fftSize: 512;
  melFilters: 26;
  /** Cepstral coefficients c[1] .. c[13] besides c[0]. */
  coefficients: 13;
  epsilon: number;
  /** DYNAMIC_RANGE_DB. */
  dynamicRange: number;
}>;
export interface FrameOptions {
  /** Window length in seconds (default 0.025). */
  window?: number;
  /** Frame step in seconds (default 0.01). */
  hop?: number;
  /** FFT size (default the next power of two of the window). */
  size?: number;
}
export interface CepstrumOptions extends FrameOptions {
  /** Mel filters (default 26). */
  filters?: number;
  /** Coefficients besides c[0] (default 13). */
  coefficients?: number;
  /** Dynamic range (dB) below the strongest value (default 60). */
  range?: number;
}
/** In-place radix-2 FFT; the length must be a power of two. */
export declare function fft(re: Float64Array, im: Float64Array): void;
/** Power spectra |X[k]|^2, k = 0 .. size / 2, of Hann-windowed frames. */
export declare function powerFrames(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: FrameOptions
): Float64Array[];
/** Triangular mel filters, one weight per FFT bin each. */
export declare function melFilterbank(
  count: number,
  size: number,
  sampleRate: number
): Float64Array[];
/** Mel cepstra c[0] .. c[13] per frame (natural log, DCT-II with sqrt(2/M)). */
export declare function mfcc(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: CepstrumOptions
): Float64Array[];
export interface DtwResult {
  cost: number;
  /** cost / path.length. */
  normalizedCost: number;
  /** Pairs [reference frame, test frame] from [0, 0] to [n - 1, m - 1]. */
  path: [number, number][];
}
/** Dynamic time warping; throws a RangeError above 25e6 cells. */
export declare function dtw<T = ArrayLike<number> | number>(
  a: ArrayLike<T>,
  b: ArrayLike<T>,
  options?: {
    /** Local distance (default Euclidean). */
    distance?: (x: T, y: T) => number;
    /** Sakoe-Chiba band 0 to 1 on relative positions (default 1). */
    band?: number;
    /**
     * Weight of the local distance on a diagonal step (default 1, which
     * keeps the path near the diagonal; 2 is the symmetric form of Sakoe &
     * Chiba 1978, which follows the signals).
     */
    diagonalWeight?: number;
  }
): DtwResult;
export interface DistortionOptions extends CepstrumOptions {
  /** Frame pairs (default frame t with frame t). */
  path?: [number, number][];
  /** Scale both signals to an RMS of 0.1 first (default true). */
  normalize?: boolean;
}
/**
 * Log-spectral distance (dB), averaged over the frame pairs whose reference
 * frame is not silent (40 dB below the loudest reference frame).
 */
export declare function logSpectralDistance(
  reference: ArrayLike<number>,
  test: ArrayLike<number>,
  sampleRate: number,
  options?: DistortionOptions
): number;
/**
 * Mel-cepstral distortion (dB) over c[1] .. c[13], averaged over the frame
 * pairs whose reference frame is not silent.
 */
export declare function melCepstralDistortion(
  reference: ArrayLike<number>,
  test: ArrayLike<number>,
  sampleRate: number,
  options?: DistortionOptions
): number;
/**
 * Mel-cepstral distortion (dB) of a recording from its own mean cepstrum c[1]
 * .. c[13] over its frames that are not silent: the score a test signal with
 * a constant spectrum of the mean shape gets from `melCepstralDistortion`.
 */
export declare function constantCepstrumDistortion(
  reference: ArrayLike<number>,
  sampleRate: number,
  options?: Omit<DistortionOptions, 'path'>
): number;
/** Pitch (Hz, 0 = unvoiced) every hop seconds by YIN. */
export declare function pitchTrack(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: { hop?: number; window?: number }
): Float64Array;
export interface F0Errors {
  /** Root mean square error over frames voiced in both (cents). */
  rmseCents: number | null;
  /** Mean error (cents, test above reference is positive). */
  meanCents: number | null;
  /** Gross pitch error: share of frames voiced in both off by more than 20 %. */
  gpe: number | null;
  /** Voicing decision error: share of frames voiced in only one track. */
  vde: number | null;
  /** f0 frame error: (gross errors + voicing errors) / frames. */
  ffe: number | null;
  /** Pearson correlation of log f0 over frames voiced in both. */
  correlation: number | null;
  voicedFrames: number;
  frames: number;
}
export declare function f0Errors(
  reference: ArrayLike<number>,
  test: ArrayLike<number>
): F0Errors;
/** F1-F3 (Hz) per frame, null for unvoiced frames. */
export declare function formantTrack(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: { hop?: number; pitch?: ArrayLike<number> }
): (number[] | null)[];
export interface FormantError {
  /** Mean absolute difference (Hz). */
  hz: number | null;
  /** Mean absolute difference in percent of the reference. */
  percent: number | null;
}
export interface FormantErrors {
  /** Frames with formants in both tracks. */
  frames: number;
  f1: FormantError;
  f2: FormantError;
  f3: FormantError;
}
export declare function formantErrors(
  reference: readonly (ArrayLike<number> | null)[],
  test: readonly (ArrayLike<number> | null)[]
): FormantErrors;
export interface EditDistance {
  distance: number;
  substitutions: number;
  deletions: number;
  insertions: number;
}
export type ErrorRateUnit = 'word' | 'char' | 'phone';
export interface ErrorRate extends EditDistance {
  referenceLength: number;
  /** distance / max(1, referenceLength). */
  rate: number;
}
/** Levenshtein distance between two token lists. */
export declare function editDistance(
  reference: ArrayLike<unknown>,
  hypothesis: ArrayLike<unknown>
): EditDistance;
export declare function tokenize(text: string, unit?: ErrorRateUnit): string[];
/** Word (WER), character (CER) or phoneme (PER) error rate. */
export declare function errorRate(
  reference: string | ArrayLike<unknown>,
  hypothesis: string | ArrayLike<unknown>,
  unit?: ErrorRateUnit
): ErrorRate;
export interface AudioInput {
  samples: ArrayLike<number>;
  sampleRate: number;
}
export interface RecordingComparison {
  /** Rate both recordings were compared at: min(16000, both rates). */
  sampleRate: number;
  /** Seconds after the silence at both ends is cut; ratio = test / reference. */
  duration: { reference: number; test: number; ratio: number };
  /** Log-spectral distance along the DTW path (dB). */
  lsd: number;
  /** Mel-cepstral distortion along the DTW path (dB). */
  mcd: number;
  f0: F0Errors;
  /** Null when `formants: false`. */
  formants: FormantErrors | null;
  timing: { rmsSeconds: number; maxSeconds: number };
  dtw: { normalizedCost: number };
  frames: { reference: number; test: number; path: number };
}
/** Align two recordings by DTW on mel cepstra and measure their distances. */
export declare function compareRecordings(
  reference: AudioInput,
  test: AudioInput,
  options?: {
    band?: number;
    window?: number;
    hop?: number;
    /** false skips the formant tracks (default true). */
    formants?: boolean;
    /** Dynamic range (dB) of the spectral distances (default 60). */
    range?: number;
  }
): RecordingComparison;

export {
  findLandmarks,
  createLandmarkDetector,
  BROAD_CLASSES,
  type BroadClass,
  type LandmarkThresholds,
  type LandmarkOptions,
  type Nucleus,
  type Landmark,
  type LandmarkResult,
  type LandmarkDetector,
} from './recognition/landmarks.js';

export {
  inverseFilter,
  INVERSE_FILTER_DEFAULTS,
  rdToTenseness,
  lfHarmonics,
  type InverseFilterOptions,
  type InverseFilterResult,
  type SourceMeasure,
  type SourceSummary,
} from './recognition/inverse-filter.js';

// Simulator-generated articulatory codebook (issue 64).
export {
  buildCodebook,
  serializeCodebook,
  parseCodebook,
  frameEnvelope,
  CODEBOOK_CHANNELS,
  GRID,
  tractResponse,
  type Codebook,
  type CodebookOptions,
  type CodebookStats,
  type CodebookChannel,
  type CodebookQuery,
  type CodebookFrame,
} from './recognition/codebook.js';

export {
  fitVoice,
  fitVoiceSteps,
  createVoiceFitter,
  type VoiceFitPart,
  type VoiceFitParameter,
  type VoiceFitState,
  type VoiceFitStep,
  type VoiceFitOptions,
  type VoiceFitFeatures,
  type VoiceFitResult,
  type VoiceFitter,
} from './analysis/voice-fit.js';

export {
  recognizeModes,
  toPlanModes,
  type ModeWord,
  type RecognizedMode,
  type RecognizedSound,
  type RecognitionModeSpan,
  type ModeRecognitionOptions,
  type ModeRecognitionInput,
} from './recognition/modes.js';

// Acoustic-to-articulatory inversion (issue 65).
export {
  type ArticulationInverter,
  type ArticulationTrack,
  type InversionCandidates,
  type InversionChannel,
  type InversionOptions,
  type InvertedPlan,
  articulationPlan,
  createArticulationInverter,
  invertArticulation,
} from './recognition/inversion.js';

export {
  audioToIpa,
  createIpaDecoder,
  type IpaDecoder,
  type IpaDecodeOptions,
  type IpaDecodeResult,
  type IpaDecodeTracks,
  type IpaLattice,
  type IpaReading,
  type IpaSegment,
  type IpaStreamOptions,
  type IpaStreamResult,
  type IpaStreamUpdate,
  type IpaSyllable,
} from './recognition/decode.js';

/** Acoustic whisper detection and tone cues on the recognition frame grid. */
export {
  findWhisper,
  whisperTones,
  type WhisperSpan,
  type WhisperMode,
  type WhisperToneCosts,
} from './recognition/whisper.js';
export {
  measureProsody,
  markProsody,
  type ProsodyOptions,
  type MeasuredProsody,
  type ProsodyModeSpan,
  type ProsodyResult,
  type ToneCosts,
} from './recognition/prosody.js';

export {
  planReading,
  planRescoring,
  rescoreHypotheses,
  scoreJob,
  warpPlan,
  type RescoredIpa,
  type RescoringJob,
  type RescoringOptions,
  type RescoringPreparation,
  type RescoringStatistics,
  type WarpedPlan,
} from './recognition/rescoring.js';

/** Set `segments: true` to include timed phonemes in recognition results. */
export {
  recognize,
  createRecognizer,
  recognizeAsync,
  type RecognitionEngine,
  type RecognitionEngineOptions,
  RECOGNITION_LEVELS,
  levelForTier,
  RecognitionError,
  type RecognitionOptions,
  type RecognitionResult,
  type RecognizedWord,
  type RecognizedSegment,
  type RecognizedSyllable,
  type RecognitionLevel,
  type RecognitionEvents,
  type Recognizer,
  type ModeSpan as RecognizedModeSpan,
} from './recognition/recognizer.js';

export declare function createRecognitionEngine(
  options?: import('./recognition/recognizer.js').RecognitionEngineOptions
): Promise<import('./recognition/recognizer.js').RecognitionEngine>;

/** Editable copy scores use zero loudness to silence all excitation. */
export {
  copyRecording,
  renderScore,
  toScore,
  type CopyOptions,
  type CopyResult,
  type CopyMetrics,
  type CopyScore,
  type CopyWarning,
  type ScoreTrack,
  type ScoreRenderOptions,
} from './session/copy.js';
