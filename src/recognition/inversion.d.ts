import type { HeadConfig, Plan } from '../index.js';
import type { FrameSet, FrameStage } from './frontend.js';
import type { Codebook } from './codebook.js';
import type { PitchTrack } from './pitch.js';
import type { FormantTrack } from './formants.js';

export interface InversionOptions {
  voice?: Partial<HeadConfig>;
  /** Retain the residual spectral envelope for offline rendering. Defaults to true. */
  equalize?: boolean;
  /** Defaults to buildCodebook(voice). */
  codebook?: Codebook;
  /** Precomputed on the same frame set; defaults to the pitch tracker. */
  pitch?: PitchTrack;
  /** Precomputed on the same frame set; defaults to the formant tracker. */
  formants?: FormantTrack;
  /** Speech candidates per frame, 1 to 64. Defaults to 16. */
  candidates?: number;
  /** Omit to use simulator calibration where available. Use true to compare
   * rendered seed spectra or false to use LPC without calibration. */
  renderedSeeds?: boolean;
  /** Multiplier on squared, planner-scaled motion. Defaults to 1. */
  smoothness?: number;
  /** Batch-only oral refinement, off by default. */
  refine?: boolean;
  /** Streaming lookahead in scored frames, default 30. */
  lag?: number;
}

export type InversionChannel =
  | 'height'
  | 'backness'
  | 'rounding'
  | 'rhotic'
  | 'palatalization'
  | 'lipAmount'
  | 'lipArea'
  | 'tongueAmount'
  | 'tongueArea'
  | 'tongueLocation'
  | 'tongueWidth'
  | 'velum'
  | 'f0'
  | 'voicing'
  | 'loudness'
  | 'aspiration'
  | 'frication'
  | 'sibilance'
  | 'trill'
  | 'glottalClosure'
  | 'lateral'
  | 'whisper';

type InversionChannels = Record<
  Exclude<InversionChannel, 'whisper'>,
  Float32Array
> & {
  /** Present when the decoder supplies a whisper mask. */
  whisper?: Float32Array;
};

export interface InversionCandidates {
  /** Row-major stride, max(32, requested candidates). */
  width: number;
  /** Actual number of candidates at each frame. */
  count: Uint8Array;
  /** Codebook row numbers, -1 for unused cells. */
  index: Int32Array;
  /** Local costs, -1 for unused cells. */
  cost: Float32Array;
}

export interface ArticulationTrack {
  frameRate: number;
  /** Number of scored analysis frames. */
  frameCount: number;
  duration: number;
  startTime: number;
  /** Number of irrevocable rows of the channel, variance and confidence arrays. */
  committed: number;
  head: HeadConfig;
  channels: InversionChannels;
  variance: InversionChannels;
  confidence: Float32Array;
  candidates: InversionCandidates;
  /** Band powers for offline render-back, available on finalization. */
  envelope?: { rate: number; bands: Float32Array };
}

export type InvertedPlan = Pick<
  Plan,
  'head' | 'frameRate' | 'frameCount' | 'duration' | 'channels'
> & {
  envelope?: ArticulationTrack['envelope'];
  tokens: [];
  segments: [];
};
export interface ArticulationInverter extends FrameStage<ArticulationTrack> {
  readonly track: ArticulationTrack;
}
export declare function invertArticulation(
  frames: FrameSet,
  options?: InversionOptions
): ArticulationTrack;
export declare function createArticulationInverter(
  frames: FrameSet,
  options?: Omit<InversionOptions, 'refine'>
): ArticulationInverter;
export declare function articulationPlan(
  track: ArticulationTrack,
  /** Set equalize to false to render edited channels alone. */
  options?: { equalize?: boolean }
): InvertedPlan;
