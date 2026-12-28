import type {
  HeadConfig,
  LanguageCode,
  Plan,
  RecordingComparison,
  SynthesizeOptions,
  VoiceFile,
} from '../index.js';
import type {
  ModeSpan,
  RecognitionResult,
  RecognizedSegment,
  RecognizedWord,
} from '../recognition/recognizer.js';
import type { VoiceSessionRecognition } from './voice-session.js';

export type ScoreRenderOptions = Pick<
  SynthesizeOptions,
  'tier' | 'sampleRate' | 'seed' | 'engine' | 'openingDetail'
>;
/**
 * `engine` renders the copy and, by its name, also selects the recogniser
 * and the voice-fit renderer of the analysis.
 */
export interface CopyOptions extends ScoreRenderOptions {
  languages?: readonly LanguageCode[];
  /** Known text to align instead of decoding. The first language selects pronunciation. */
  transcript?: string;
  voice?: VoiceFile | HeadConfig | string;
  impose?: Partial<
    Record<'durations' | 'pitch' | 'voicing' | 'loudness' | 'modes', boolean>
  >;
  /** Fit a time-varying magnitude response to the simulated audio. */
  matchSpectrum?: boolean;
  /** Offline fit to a particular recording. Includes and supersedes matchSpectrum. */
  matchPaths?: boolean;
  /** Estimate background from this many initial milliseconds without speech.
   * Analysis and metrics then use the noise-reduced recording. */
  noisePrefixMs?: number;
  refine?: boolean;
  refineBudget?: number;
  /** Optional source distances, timing errors and spectral fit dimensions. */
  trace?: (
    event:
      | { stage: 'copy-background'; prefixMs: number }
      | { stage: 'copy-paths'; rate: number; knots: number; taps: number }
      | { stage: 'copy-spectrum'; rate: number; frames: number; bands: number }
      | {
          stage: 'copy-source';
          fittedError: number;
          modalError: number;
          quieterError: number;
        }
      | {
          stage: 'copy-timing';
          quieterMs: number | null;
          standardMs: number | null;
          reducedAspiration: boolean;
        }
  ) => void;
}
export interface ScoreTrack {
  /** Frames per second. */
  rate: number;
  values: number[];
}
export interface CopyScore {
  format: 'voice-simulator/score';
  version: 1;
  duration: number;
  voice: VoiceFile;
  language?: LanguageCode;
  /** Original phonetic context, including phrase boundaries. */
  ipa?: string;
  words: RecognizedWord[];
  segments: Omit<RecognizedSegment, 'confidence'>[];
  /** Hertz, with zero denoting unvoiced frames. */
  f0: ScoreTrack;
  /** Measured gain on vocal fold vibration, from zero to one. */
  voicing?: ScoreTrack & {
    /** Minimum excitation before applying the gain during sustained voicing conflicts. Absent means zero. */
    floor?: number;
  };
  /** Linear gain. Zero silences airflow and vibration during replay. */
  loudness: ScoreTrack;
  modes: ModeSpan[];
  /** Analysis rate in Hz and whole-dB gains every 62.5 Hz, one row per 8 ms. */
  spectrum?: { rate: number; gains: number[][] };
  /** Recording-specific impulse responses in units of 1/4096, 74 taps every 76 analysis samples. */
  paths?: { spectrum: NonNullable<CopyScore['spectrum']>; gains: number[][] };
  planDuration?: number;
  render?: Omit<ScoreRenderOptions, 'engine'>;
  articulation?: Partial<
    Record<'height' | 'backness' | 'rounding', ScoreTrack>
  >;
}
export type CopyWarning =
  | { ipa: string; start: number; requested: number; duration: number }
  | { message: string };
export interface CopyMetrics extends RecordingComparison {
  /** Mean absolute start-time difference in milliseconds on paired syllables. */
  timingError: number | null;
  warnings: CopyWarning[];
}
interface RenderedScore {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
}
export interface CopyResult extends RenderedScore {
  score: CopyScore;
  voice: VoiceFile;
  recognition: VoiceSessionRecognition & { segments: RecognizedSegment[] };
  metrics: CopyMetrics;
}
/** Copy speech into an editable score. Short 16 kHz recordings of stock
 * English voices can recover the synthesis plan by waveform verification. */
export function copyRecording(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: CopyOptions
): CopyResult;
export function renderScore(
  score: CopyScore,
  options?: ScoreRenderOptions
): RenderedScore;
export function toScore(
  plan: Plan,
  recognition: RecognitionResult | VoiceSessionRecognition,
  voice: VoiceFile
): CopyScore;
