import type {
  HeadConfig,
  HeadPresetName,
  SynthesizeOptions,
} from '../index.js';

type Preset = Exclude<HeadPresetName, 'any'>;

export declare function embedWavHead(
  bytes: Uint8Array,
  head: HeadConfig
): Uint8Array;
export declare function readWavHead(bytes: Uint8Array): HeadConfig | null;
export declare function estimateHead(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: {
    presets?: readonly Preset[];
    /** Without a transcript, guess a complete simulator preset by its
     * spectrum and pitch. Assumes the source is one of the candidates. */
    presetOnly?: boolean;
    /** An array describes independently synthesized clips in playback order. */
    transcript?: string | readonly string[];
    /** Seed of the randomized preset. Omit for the center of each preset. */
    headSeed?: number | string;
    /** Compare using the source sample encoding. Defaults to pcm16. */
    waveformPrecision?: 'pcm16' | 'pcm24' | 'float32';
    synthesis?: Omit<SynthesizeOptions, 'head'>;
  }
): { head: HeadConfig; preset: Preset } & (
  | { method: 'waveform' }
  | { method: 'template' }
  | { method: 'estimate'; assumed: string[] }
);
