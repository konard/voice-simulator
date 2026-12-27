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
  'tier' | 'sampleRate' | 'seed' | 'engine'
>;
/**
 * `engine` renders the copy and, by its name, also selects the recogniser
 * and the voice-fit renderer of the analysis.
 */
export interface CopyOptions extends ScoreRenderOptions {
  languages?: readonly LanguageCode[];
  voice?: VoiceFile | HeadConfig | string;
  impose?: Partial<
    Record<'durations' | 'pitch' | 'voicing' | 'loudness' | 'modes', boolean>
  >;
  refine?: boolean;
  refineBudget?: number;
  /** Whispery source distances in dB and, for waveguide replays, syllable timing errors in ms. */
  trace?: (
    event:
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
