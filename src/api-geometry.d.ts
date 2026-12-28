import type {
  AudioTier,
  GPUDeviceLike,
  HeadConfig,
  Mesh,
  Plan,
  VisualTier,
} from './index.js';
import type {
  Engine,
  EngineName,
  EngineRenderer,
  TubeOptions,
} from './api-acoustics.js';

// Geometry
export interface Path {
  points: Float32Array;
  count: number;
  sectionLength: number;
}
export declare const MESH_LODS: readonly object[];
export declare function headLandmarks(
  head?: HeadConfig
): Record<string, number[]>;
export declare function tractCenterline(
  head?: HeadConfig,
  options?: { sections?: number; length?: number }
): Path;
export declare function nasalCenterline(
  head: HeadConfig,
  options: {
    sections?: number;
    velumDistance: number;
    length: number;
    tractLength?: number;
  }
): Path;
export declare function headMesh(
  head?: HeadConfig,
  options?: { lod?: number }
): Mesh;

export declare const NOSE_ASPECT: number;
export declare function noseAxes(area: number): number[];
export declare function sectionAxes(
  area: number,
  position: number,
  head?: HeadConfig
): number[];
export declare function tractAxes(
  head: HeadConfig,
  restAreas: ArrayLike<number>
): (area: number, position: number) => number[];
export declare function tubeMesh(
  path: Path,
  areas: ArrayLike<number>,
  options?: TubeOptions
): Mesh;
export declare function updateTubeMesh(
  mesh: Mesh,
  path: Path,
  areas: ArrayLike<number>,
  options?: TubeOptions
): Mesh;
/** Columns across the mouth and points around each lip section per LOD. */
export declare const LIP_LODS: readonly { columns: number; ring: number }[];
/** Semi-axes (cm) of the lip opening for an area (cm²) and rounding 0..1. */
export declare function lipOpening(
  area: number,
  rounding: number,
  head: HeadConfig
): [number, number];
/** Upper and lower lip; the vertex count depends only on `lod`. */
export declare function lipsMesh(
  head?: HeadConfig,
  options?: { area?: number; rounding?: number; lod?: number }
): Mesh;
export declare function deformJaw(
  base: Float32Array,
  target: Float32Array,
  head: HeadConfig,
  openness: number
): Float32Array;
export declare function meshesToObj(meshes: Mesh[]): string;
export declare function headModel(
  head: HeadConfig,
  options?: {
    lod?: number;
    state?: Record<string, number>;
    /** Articulators from registered sources (see composeAnatomy). */
    anatomy?: AnatomySelection;
    /** Scale the sources to the head. */
    scale?: boolean;
  }
): (Mesh & { name: string })[];
export declare function headModelObj(
  head: HeadConfig,
  options?: { lod?: number; state?: Record<string, number> }
): string;
/** Binary glTF 2.0 of the whole head model, in metres. */
export declare function headModelGlb(
  head: HeadConfig,
  options?: { lod?: number; state?: Record<string, number> }
): Uint8Array;
/** Part colours (sRGB integers), roughness and opacity of the glTF export. */
export declare const PART_MATERIALS: Readonly<
  Record<string, { color: number; roughness: number; opacity?: number }>
>;
export declare function vertexNormals(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>
): Float32Array;
/** Binary glTF 2.0; `scale` defaults to 0.01 (centimetres to metres). */
export declare function meshesToGlb(
  meshes: (Mesh & { name: string })[],
  options?: { scale?: number; generator?: string }
): Uint8Array;
export declare function parseGlb(bytes: Uint8Array): {
  json: Record<string, unknown>;
  meshes: (Mesh & { name: string; normals: Float32Array })[];
};

// Levels of detail
export declare const AUDIO_TIERS: readonly AudioTier[];
/** Name of the tier used when no tier or solver is given ('studio', 3D). */
export declare const DEFAULT_AUDIO_TIER: string;
/** Index of a tier in AUDIO_TIERS; throws `Unknown audio tier: <name>`. */
export declare function audioTierIndex(name: string): number;
/**
 * Index of `minimal`: where automatic quality starts. The narrow-band tiers
 * (telephone, narrowband, wideband) lie below it.
 */
export declare const BASE_AUDIO_LEVEL: number;
export declare const VISUAL_TIERS: readonly VisualTier[];
export declare class LodGovernor<T extends { cost: number } = AudioTier> {
  constructor(options?: {
    tiers?: readonly T[];
    level?: number;
    target?: number;
    smoothing?: number;
    margin?: number;
    dwell?: number;
    maxLevel?: number;
  });
  level: number;
  load: number;
  readonly tier: T;
  predict(level: number): number;
  record(busy: number, budget: number): boolean;
}
/**
 * Pick the most detailed tier that fits the target. Tiers predicted to
 * need more than `skip` (default 2) times the target are not measured.
 */
export declare function chooseTier<T>(
  measure: (tier: T, options: { limit: number }) => number,
  options?: ChooseTierOptions<T>
): TierChoice;
/** chooseTier with an asynchronous `measure` (tiers measured on the GPU). */
export declare function chooseTierAsync<T>(
  measure: (tier: T, options: { limit: number }) => Promise<number> | number,
  options?: ChooseTierOptions<T>
): Promise<TierChoice>;
/**
 * chooseTierAsync on the CPU, then on the GPU (when `gpu`) for the
 * accelerated tiers (3D by default) above the CPU's choice.
 */
export declare function chooseTierWithGpu<T>(
  measure: (
    tier: T,
    options: { limit: number; gpu: boolean }
  ) => Promise<number> | number,
  options?: ChooseTierOptions<T> & {
    gpu?: boolean;
    accelerated?: (tier: T) => boolean;
  }
): Promise<GpuTierChoice>;
/**
 * The GPU stage of chooseTierWithGpu on its own: the accelerated tiers
 * above `cpu.level` measured with `measure`; nothing without `gpu`.
 */
export declare function chooseGpuTier<T>(
  measure: (tier: T, options: { limit: number }) => Promise<number> | number,
  cpu: TierChoice,
  options?: ChooseTierOptions<T> & {
    gpu?: boolean;
    accelerated?: (tier: T) => boolean;
  }
): Promise<GpuTierChoice>;
export interface GpuTierChoice extends TierChoice {
  /** Whether the chosen tier runs on the GPU. */
  gpu: boolean;
  /** Load of each tier on the GPU, null where not measured there. */
  gpuLoads: (number | null)[];
}
export interface ChooseTierOptions<T> {
  tiers?: readonly T[];
  target?: number;
  skip?: number;
}
export interface TierChoice {
  level: number;
  loads: number[];
  measured: boolean[];
}
/** Most detailed tier below `level` predicted to fit `target`. */
export declare function fallbackLevel(
  tiers: readonly { cost: number }[],
  level: number,
  load: number,
  target?: number
): number;
/**
 * The tier of a running utterance (issue 29): down within `downAfter`
 * (0.1 s) of a load above `target`, up one level after `upAfter` (3 s) of
 * headroom, never back to a level it left.
 */
export declare class StreamGovernor<T extends { cost: number } = AudioTier> {
  constructor(options?: {
    tiers?: readonly T[];
    level?: number;
    maxLevel?: number;
    target?: number;
    smoothing?: number;
    downAfter?: number;
    upAfter?: number;
    margin?: number;
  });
  level: number;
  readonly maxLevel: number;
  /** The highest level it may go up to: below every level it left. */
  readonly ceiling: number;
  /** Smoothed busy / audio, null before the first record. */
  readonly load: number | null;
  /** Seconds of audio since the last switch. */
  readonly since: number;
  /** A level to switch to, or null. */
  record(busy: number, audio: number): number | null;
  /** The player ran dry: one level down, or null at level 0. */
  underrun(): number | null;
  /** The stream switched to `level`: the load is predicted for it. */
  switched(level: number): void;
}
/** Detects in the first moments of an utterance that a tier is too slow. */
export declare class OverloadDetector {
  constructor(options?: {
    threshold?: number;
    minAudio?: number;
    maxAudio?: number;
  });
  readonly load: number;
  record(busy: number, audio: number): boolean;
}
/**
 * Load of a tier; stops early once the load exceeds `limit`. With
 * `repeats` (default 1) the median of that many measurements.
 */
export declare function measureAudioTier(
  tier: AudioTier,
  options?: {
    head?: HeadConfig;
    ipa?: string;
    seconds?: number;
    limit?: number;
    repeats?: number;
    /** Default `'auto'`; see createEngine. */
    engine?: EngineName | Engine;
  }
): number;
export declare function benchmarkAudioTiers(options?: {
  target?: number;
  head?: HeadConfig;
  seconds?: number;
  repeats?: number;
  /** Seconds spent rendering the cheap tiers before measuring (default 0). */
  warmUp?: number;
  /** Default `'auto'`; see createEngine. */
  engine?: EngineName | Engine;
}): {
  level: number;
  tier: AudioTier;
  loads: number[];
  measured: boolean[];
};
/**
 * measureAudioTier on the backend the app would use: with a WebGPU
 * `device` the 3D tiers run on the GPU, `chunk` samples per dispatch.
 */
export declare function measureAudioTierAsync(
  tier: AudioTier,
  options?: {
    head?: HeadConfig;
    ipa?: string;
    seconds?: number;
    limit?: number;
    device?: GPUDeviceLike | null;
    chunk?: number;
    engine?: EngineName | Engine;
  }
): Promise<number>;
/** benchmarkAudioTiers with the 3D tiers on a WebGPU `device` when given. */
export declare function benchmarkAudioTiersAsync(options?: {
  target?: number;
  head?: HeadConfig;
  seconds?: number;
  device?: GPUDeviceLike | null;
  engine?: EngineName | Engine;
}): Promise<GpuTierChoice & { tier: AudioTier }>;
/** The utterance every benchmark renders. */
export declare const BENCHMARK_IPA: string;
/**
 * Renderer for the first `seconds` (default 0.3) of the benchmark
 * utterance, with the voxel model `model` (built when not given) for the
 * 3D tiers.
 */
export declare function benchmarkRenderer(
  tier: AudioTier,
  options?: {
    head?: HeadConfig;
    ipa?: string;
    seconds?: number;
    device?: GPUDeviceLike | null;
    engine?: EngineName | Engine;
    model?: object | null;
  }
): EngineRenderer;

// Silent device benchmark (issue 28)
/** Version of the benchmarkDevice procedure; cached results of another are measured again. */
export declare const BENCHMARK_VERSION: number;
/** The renderer a fake `measure` of benchmarkDevice returns (tests). */
export interface BenchmarkProbeRenderer {
  sampleRate: number;
  /** Renders into `block`, returns the samples written. */
  render(block: Float32Array): number;
  done?: boolean;
  free?(): void;
}
export interface BenchmarkDeviceOptions {
  /** Default `'auto'`; see createEngine. */
  engine?: EngineName | Engine;
  head?: HeadConfig;
  /** Largest load of a chosen tier (default 0.8). */
  target?: number;
  /** CPU seconds the benchmark may spend (default 1). */
  budget?: number;
  /** Seconds of work between pauses (default 0.02). */
  slice?: number;
  /** Seconds of audio per tier (default 0.06). */
  probe?: number;
  /** Last tier to consider (default the last one). */
  maxLevel?: number;
  /** A partial result to continue. */
  resume?: DeviceBenchmark | null;
  /** True when speech is waiting: the benchmark returns a partial result. */
  paused?: () => boolean;
  /** Clock in ms (default performance.now). */
  now?: () => number;
  /** Called between slices (default: setTimeout 0). */
  pause?: () => Promise<void>;
  /** Makes the renderer of a probe (tests). */
  measure?: (
    tier: AudioTier,
    info: {
      warmup: boolean;
      index: number;
      seconds: number;
      head?: HeadConfig;
      engine: Engine;
    }
  ) => BenchmarkProbeRenderer;
  /** Default AUDIO_TIERS. */
  tiers?: readonly AudioTier[];
}
export interface DeviceBenchmark {
  version: number;
  engine: { name: string; simd: boolean; threads: number };
  /** The chosen level (index in AUDIO_TIERS). */
  level: number;
  tier: AudioTier;
  /** Load of every tier up to maxLevel; predicted where not measured. */
  loads: number[];
  measured: boolean[];
  /** CPU seconds spent, summed over the slices. */
  cpuSeconds: number;
  /** Seconds of the longest slice. */
  longestSlice: number;
  /** Stopped by `paused()`; pass it as `resume` to continue. */
  partial: boolean;
}
/**
 * Measure, in slices and within a CPU budget, how fast this device renders
 * each audio tier and choose the most precise one with 20 % headroom.
 */
export declare function benchmarkDevice(
  options?: BenchmarkDeviceOptions
): Promise<DeviceBenchmark>;
/**
 * The highest level whose load is at most `target` (measured) or
 * 0.7 × `target` (predicted), every lower level passing too; 0 if none.
 */
export declare function chooseLevel(
  loads: readonly number[],
  measured: readonly boolean[],
  target?: number
): number;
/**
 * The level automatic quality starts at before the benchmark answers:
 * `narrowband` with at most 2 cores or 2 GB of memory, else `minimal`.
 */
export declare function startLevel(hints?: {
  hardwareConcurrency?: number;
  deviceMemory?: number;
}): number;
/** `medium` when the battery is not charging and below 20 %, else the last level. */
export declare function batteryLevelCap(
  battery?: { charging?: boolean; level?: number } | null
): number;

// Audio formats (issue 5)
/** One channel, or a list of equally long channels (interleaved on write). */
export type AudioSamples = ArrayLike<number> | ArrayLike<number>[];
/** Integer PCM (8/16/24/32 bits, default 16) or float (32/64 bits). */
export interface SampleEncoding {
  bitDepth?: number | string;
  float?: boolean;
}
/** Decoded file, mixed down to mono. */
export interface DecodedAudio {
  sampleRate: number;
  samples: Float32Array;
  /** Channels in the file before mixdown. */
  channels: number;
  bitDepth: number;
  float: boolean;
}
export type AudioFormatName = 'wav' | 'flac' | 'aiff' | 'au' | 'raw';
export interface AudioFormat {
  name: AudioFormatName;
  label: string;
  extension: string;
  extensions: readonly string[];
  mimeType: string;
  bitDepths: readonly number[];
  floatBitDepths: readonly number[];
  lossless: boolean;
  /** Can be sent before the length is known (audioStreamEncoder). */
  streamable: boolean;
  encode(
    samples: AudioSamples,
    sampleRate: number,
    options?: SampleEncoding
  ): Uint8Array;
  decode(bytes: Uint8Array): DecodedAudio;
}
export interface AudioEncodingOptions extends SampleEncoding {
  format?: AudioFormatName | string;
}
export declare const AUDIO_FORMATS: Readonly<
  Record<AudioFormatName, AudioFormat>
>;
export declare const AUDIO_FORMAT_NAMES: readonly AudioFormatName[];
export declare function audioFormat(name?: string): AudioFormat;
export declare function audioEncoding(options?: AudioEncodingOptions): {
  format: AudioFormat;
  bitDepth: number;
  float: boolean;
};
export declare function encodeAudio(
  samples: AudioSamples,
  sampleRate: number,
  options?: AudioEncodingOptions
): Uint8Array;
export declare function decodeAudio(
  bytes: Uint8Array | ArrayBuffer,
  options?: AudioEncodingOptions & {
    sampleRate?: number;
    channels?: number;
    maxSeconds?: number;
  }
): DecodedAudio & { format: AudioFormatName };
export declare function detectAudioFormat(
  bytes: Uint8Array
): 'wav' | 'aiff' | 'au' | 'flac' | null;
export declare function formatFromFileName(
  fileName: string
): AudioFormatName | null;
export declare function audioStreamEncoder(
  format: 'wav' | 'au' | 'raw' | string,
  sampleRate: number,
  options?: SampleEncoding
): {
  format: AudioFormatName;
  mimeType: string;
  header: Uint8Array;
  encode(samples: ArrayLike<number>): Uint8Array;
};
export declare function encodeAiff(
  samples: AudioSamples,
  sampleRate: number,
  options?: SampleEncoding
): Uint8Array;
export declare function decodeAiff(bytes: Uint8Array): DecodedAudio;
export declare function encodeAu(
  samples: AudioSamples,
  sampleRate: number,
  options?: SampleEncoding
): Uint8Array;
export declare function decodeAu(bytes: Uint8Array): DecodedAudio;
export declare function auHeader(
  sampleRate: number,
  dataLength?: number,
  channels?: number,
  options?: SampleEncoding
): Uint8Array;
/** Lossless FLAC, 8/16/24-bit integer samples only. */
export declare function encodeFlac(
  samples: AudioSamples,
  sampleRate: number,
  options?: { bitDepth?: number | string }
): Uint8Array;
export declare function decodeFlac(bytes: Uint8Array): DecodedAudio;
/** Headerless little-endian samples (s8, s16le, s24le, s32le, f32le, f64le). */
export declare function encodeRaw(
  samples: AudioSamples,
  sampleRate?: number,
  options?: SampleEncoding
): Uint8Array;
export declare function decodeRaw(
  bytes: Uint8Array,
  options?: SampleEncoding & { sampleRate?: number; channels?: number }
): DecodedAudio;
export {
  createResampler,
  createStreamResampler,
  resample,
  type StreamResampler,
} from './audio/resample.js';
export {
  addNoise,
  createNoise,
  NOISE_TYPES,
  type NoiseOptions,
  type NoiseType,
} from './audio/noise.js';

export interface Teeth {
  /** Inter-incisor gap (cm). */
  gap: number;
  /** Open area between the incisal edges (cm²). */
  area: number;
  /** Span along the tract from the glottis (cm). */
  start: number;
  end: number;
  /** Section most covered by the teeth. */
  index?: number;
  /** First section in front of the teeth. */
  outlet?: number;
}
export declare const INCISOR_THICKNESS: number;
export declare const REST_GAP: number;
export declare const SIBILANT_GAP: number;
export declare function incisorDepth(head: HeadConfig): number;
export declare function teethWidth(head: HeadConfig): number;
export declare function teethGap(
  state: Record<string, number>,
  head: HeadConfig
): number;
export declare function dentition(
  state: Record<string, number>,
  head: HeadConfig,
  length: number
): Teeth;
export declare function carveTeeth(
  areas: Float64Array,
  teeth: Teeth,
  length: number
): number;
export declare function arcPoint(
  distance: number,
  layout: { pharynx: number; bend: number; origin: number[] }
): { point: number[]; tangent: number[] };
export interface AnatomyLod {
  arch: number;
  profile: number;
  tongue: number;
  across: number;
  velum: number;
}
export interface AnatomyOptions {
  lod?: number;
  state?: Record<string, number>;
  /** Precomputed tractShape(state, head). */
  shape?: object;
}
export declare const ANATOMY_LODS: readonly AnatomyLod[];
export declare function jawAngle(gap: number, head: HeadConfig): number;
export declare function jawOpenness(gap: number, head: HeadConfig): number;
export declare function incisorEdges(
  gap: number,
  head: HeadConfig
): { upper: number[]; lower: number[] };
export declare function upperTeethMesh(
  head: HeadConfig,
  options?: { lod?: number }
): Mesh;
export declare function lowerTeethMesh(
  head: HeadConfig,
  options?: { lod?: number; gap?: number }
): Mesh;
export declare function tongueMesh(
  head: HeadConfig,
  options?: AnatomyOptions
): Mesh;
export declare function palateMesh(
  head: HeadConfig,
  options?: { lod?: number }
): Mesh;
export declare function velumMesh(
  head: HeadConfig,
  options?: { lod?: number; velum?: number }
): Mesh;
export declare function anatomyMeshes(
  head: HeadConfig,
  options?: AnatomyOptions
): (Mesh & { name: string })[];
/** Pivot (cm), angle (radians) and point motion of the jaw for a gap. */
export declare function jawPose(
  gap: number,
  head: HeadConfig
): {
  pivot: number[];
  angle: number;
  move: (point: number[]) => number[];
};

// Anatomy from other 3D sources, switched part by part
export type AnatomyPart =
  | 'upperTeeth'
  | 'lowerTeeth'
  | 'tongue'
  | 'palate'
  | 'velum';
/** A segmented 3D dataset: one mesh per part (mm) and its key points. */
export interface AnatomySource {
  readonly name: string;
  readonly citation: string;
  readonly license: string;
  readonly parts: Partial<Record<AnatomyPart, Mesh>>;
  readonly keyPoints: Record<string, number[]>;
  /** Distance (mm) between the upper first molars' occlusal points. */
  readonly archWidth: number;
}
/** One source for every part it has, or a source per part. */
export type AnatomySelection =
  | string
  | AnatomySource
  | Partial<Record<AnatomyPart, string | AnatomySource>>;
export interface RigidTransform {
  rotation: number[][];
  translation: number[];
  scale?: number;
}
export declare const ANATOMY_PARTS: readonly AnatomyPart[];
export declare const DENTAL_KEY_POINTS: readonly string[];
export declare const PROCEDURAL: 'procedural';
/** Vertex clustering cube (mm) per anatomy LOD; 0 keeps every vertex. */
export declare const SOURCE_LOD_CELLS: readonly number[];
export declare function anatomySource(
  name: string,
  meshes: Mesh[],
  options?: {
    roles?: Record<string, (name: string) => boolean>;
    keyPoints?: Record<string, number[]>;
    citation?: string;
    license?: string;
  }
): AnatomySource;
export declare function anatomySourceFromGlb(
  name: string,
  bytes: ArrayBuffer | Uint8Array,
  options?: {
    scale?: number;
    mirror?: boolean;
    roles?: Record<string, (name: string) => boolean>;
    citation?: string;
    license?: string;
  }
): AnatomySource;
export declare function registerAnatomySource(
  source: AnatomySource
): AnatomySource;
export declare function unregisterAnatomySource(name: string): boolean;
export declare function anatomySourceNames(): string[];
export declare function anatomySourceParts(): Record<string, AnatomyPart[]>;
export declare function anatomySelection(
  selection?: AnatomySelection
): Partial<Record<AnatomyPart, AnatomySource>>;
export declare function similarityFit(
  source: number[][],
  target: number[][]
): RigidTransform & { scale: number };
export declare function fitAnatomySource(
  source: AnatomySource,
  head: HeadConfig,
  options?: { fit?: string[]; scale?: boolean }
): RigidTransform;
export declare function composeAnatomy(
  head: HeadConfig,
  options?: AnatomyOptions & {
    anatomy?: AnatomySelection;
    scale?: boolean;
    fit?: string[];
  }
): (Mesh & { name: string; source: string })[];
/** Head whose mouthWidth gives the source's intermolar arch width. */
export declare function sourceHead(
  head: HeadConfig,
  source: string | AnatomySource
): HeadConfig;
/** Mesh with its vertices clustered into cubes of `cell`. */
export declare function clusterVertices(mesh: Mesh, cell: number): Mesh;

/** The HuBMAP HRA Visible Human mouth and larynx (CC BY 4.0). */
export declare const HRA: {
  readonly name: string;
  readonly citation: string;
  readonly license: string;
  readonly urls: { readonly male: string[]; readonly female: string[] };
  readonly units: string;
};
/** HRA meshes in millimetres, head frame, fetched just in time. */
export declare function fetchHra(
  sex: 'male' | 'female',
  options?: { fetchFn?: typeof fetch }
): Promise<(Mesh & { name: string })[]>;
/** The HRA male or female as source `hra-male` or `hra-female`. */
export declare function hraSource(
  sex: 'male' | 'female',
  options?: { fetchFn?: typeof fetch }
): Promise<AnatomySource>;

// Mouths read as MRI is read, from any glTF, and compared key point for
// key point (millimetres, y up, z forward, the model's left at -x).
export interface NamedMesh extends Mesh {
  name: string;
}
export type MeshNames = string[] | ((name: string) => boolean);
/** The JSON chunk of a .glb and where its binary chunk starts. */
export declare function glbJson(bytes: Uint8Array): {
  json: Record<string, unknown>;
  binOffset: number;
};
/** Accessors (positions, indices) the selected nodes' meshes read. */
export declare function meshAccessors(
  json: Record<string, unknown>,
  options?: { names?: MeshNames }
): number[];
/** Triangle meshes of the selected nodes, in world coordinates. */
export declare function gltfMeshes(
  json: Record<string, unknown>,
  read: (accessor: number) => ArrayLike<number>,
  options?: { names?: MeshNames; scale?: number }
): NamedMesh[];
export declare function readGlbMeshes(
  bytes: Uint8Array,
  options?: { names?: MeshNames; scale?: number }
): NamedMesh[];
/** Meshes of a remote .glb, fetching only the bytes they need. */
export declare function fetchGlbMeshes(
  url: string,
  options?: { names?: MeshNames; scale?: number; fetchFn?: typeof fetch }
): Promise<NamedMesh[]>;
export type KeyPoint =
  | 'upperIncisor'
  | 'lowerIncisor'
  | 'upperFirstMolar'
  | 'upperSecondMolar'
  | 'staphylion'
  | 'palateVault'
  | 'uvula'
  | 'tongueTip'
  | 'tongueDorsum'
  | 'glottis';
export type KeyPoints = Record<KeyPoint, number[]>;
export interface SortedTooth {
  jaw: 'upper' | 'lower';
  side: 'l' | 'r';
  type: number;
  positions: ArrayLike<number>;
}
export declare const KEY_POINTS: readonly KeyPoint[];
export declare const HRA_PARTS: Readonly<
  Record<string, (name: string) => boolean>
>;
/** Connected shells of a mesh, split vertices welded, largest first. */
export declare function meshShells(
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  tolerance?: number
): Mesh[];
/** Teeth of an arch sorted into sides and types (0 central incisor). */
export declare function classifyTeeth(
  shells: { positions: ArrayLike<number>; indices: ArrayLike<number> }[],
  jaw: 'upper' | 'lower',
  options?: { leftSign?: number }
): SortedTooth[];
export declare function midsagittalPoints(
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  midline?: number
): number[][];
/** Points of the parasagittal cut at x, densified to 0.25 mm. */
export declare function sagittalPoints(
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  x: number
): number[][];
export declare function mouthKeyPoints(
  parts: Record<string, unknown>,
  midline?: number
): KeyPoints;
export declare function glottisPoint(larynx: {
  arytenoids: Mesh[];
  thyroid: Mesh;
}): number[];
/** The model's key points for a head at rest. */
export declare function modelKeyPoints(head: HeadConfig): KeyPoints;
/** Rigid fit of the model onto a reference and the distances after it. */
export declare function compareKeyPoints(
  model: Partial<KeyPoints>,
  reference: Partial<KeyPoints>,
  options?: { fit?: KeyPoint[] }
): {
  transform: {
    rotation: number[][];
    translation: number[];
    scale: number;
    rms: number;
  };
  distances: Partial<Record<KeyPoint, number>>;
  rms: number;
  fitted: KeyPoint[];
};
export declare function referenceParts(
  meshes: NamedMesh[],
  roles?: Record<string, (name: string) => boolean>
): Record<string, NamedMesh[]>;
export declare function sortedReferenceTeeth(
  parts: Record<string, NamedMesh[]>
): SortedTooth[];
/** Tooth landmarks of a reference's arches (see toothLandmarks). */
export declare function referenceTeeth(parts: Record<string, NamedMesh[]>): {
  jaw: 'upper' | 'lower';
  side: 'l' | 'r';
  type: number;
  occlusal: number[];
  width: number | null;
  thickness: number | null;
}[];
export declare function referenceKeyPoints(
  parts: Record<string, NamedMesh[]>
): KeyPoints & { midline: number };
/** Degrees of a long axis from vertical, positive with its top forward. */
export declare function sagittalLean(positions: ArrayLike<number>): number;
/** Degrees of an incisor crown's labial face from vertical. */
export declare function labialLean(
  positions: ArrayLike<number>,
  jaw: 'upper' | 'lower',
  options?: { crown?: number }
): number;
/** Mean lean of each jaw's central incisors (degrees). */
export declare function incisorLean(
  teeth: SortedTooth[],
  measure?: (tooth: SortedTooth) => number
): { upper: number; lower: number };
/** Labial-face lean of the model's central incisors at rest (degrees). */
export declare function modelIncisorLean(head: HeadConfig): {
  upper: number;
  lower: number;
};
/** Clinical distances (mm) between key points. */
export declare function keyPointMeasures(points: KeyPoints): {
  incisorToStaphylion: number;
  velumChord: number;
  overjet: number;
  overbite: number;
  dorsumHeight: number;
  palateHeight: number;
  glottisDepth: number;
};
/** Mirror meshes in x, keeping their faces outward. */
export declare function mirrorX<T extends Mesh>(meshes: T[]): T[];

// Face animation: ARKit blendshapes, VRM expressions and Oculus visemes
export type VisemeFormat = 'arkit' | 'vrm' | 'oculus';
export declare const ARKIT_BLENDSHAPES: readonly string[];
export declare const VRM_VISEMES: readonly ['aa', 'ih', 'ou', 'ee', 'oh'];
export declare const OVR_VISEMES: readonly string[];
export declare const VISEME_FORMATS: Readonly<
  Record<VisemeFormat, readonly string[]>
>;
/** Largest inter-incisor opening (cm), jawOpen 1. */
export declare const MAX_OPENING: number;
export interface VowelShapes {
  aa: number;
  ee: number;
  ih: number;
  oh: number;
  ou: number;
}
/** Physical face measures of an articulator state. */
export interface FaceRig {
  /** Inter-incisor gap (cm). */
  gap: number;
  /** Jaw rotation (radians) about the jaw pivot. */
  jawAngle: number;
  /** Jaw angle over the angle at the largest opening, 0..1. */
  jawOpen: number;
  /** Lip opening width and height (cm). */
  lipWidth: number;
  lipHeight: number;
  lipsSealed: number;
  /** Lip opening beyond the incisor gap (cm). */
  lipParting: number;
  /** Forward push of the lips (cm): the lipProtrusion channel. */
  protrusion: number;
  /** Larynx above its place in the vowel (cm, negative lowered). */
  larynxHeight: number;
  rounding: number;
  spread: number;
  bilabial: number;
  labiodental: number;
  roundedLabial: number;
  tongueAmount: number;
  tongueLocation: number;
  tongue: {
    dental: number;
    alveolar: number;
    postalveolar: number;
    palatal: number;
    velar: number;
  };
  sibilance: number;
  rhotic: number;
  lateral: number;
  nasal: number;
  vowel: VowelShapes;
  silence: number;
}
export interface VisemeTrack {
  format: VisemeFormat;
  fps: number;
  duration: number;
  names: readonly string[];
  frames: { time: number; weights: Record<string, number> }[];
}
export declare function vowelShapes(state: {
  height?: number;
  backness?: number;
  rounding?: number;
}): VowelShapes;
export declare function faceRig(
  state: Record<string, number>,
  head?: Partial<HeadConfig>,
  options?: { shape?: object; maxOpening?: number }
): FaceRig;
export declare function arkitBlendshapes(rig: FaceRig): Record<string, number>;
export declare function vrmExpressions(rig: FaceRig): Record<string, number>;
export declare function ovrVisemes(rig: FaceRig): Record<string, number>;
export declare function rigWeights(
  rig: FaceRig,
  format: VisemeFormat
): Record<string, number>;
export declare function visemeTrack(
  plan: Plan,
  head?: Partial<HeadConfig>,
  options?: {
    fps?: number;
    format?: VisemeFormat;
    maxOpening?: number;
    digits?: number;
  }
): VisemeTrack;
export declare function rigFrames<T>(
  plan: Plan,
  head: Partial<HeadConfig> | undefined,
  options: { fps?: number; maxOpening?: number },
  weigh: (rig: FaceRig) => T
): { fps: number; frames: { time: number; weights: T }[] };
export interface RigBinding {
  format: VisemeFormat | null;
  targets: { name: string; index: number; channel: string }[];
}
export declare function bindRig(
  names: readonly string[],
  options?: { format?: VisemeFormat }
): RigBinding;
export declare function rigFrame(
  binding: RigBinding,
  rig: FaceRig
): Record<string, number>;
export declare function characterTrack(
  plan: Plan,
  head: Partial<HeadConfig> | undefined,
  names: readonly string[],
  options?: { fps?: number; maxOpening?: number; format?: VisemeFormat }
): {
  format: VisemeFormat | null;
  fps: number;
  duration: number;
  names: string[];
  frames: { time: number; weights: number[] }[];
};
export interface VrmBind {
  node?: number;
  mesh?: number;
  index: number;
  weight: number;
}
export declare function vrmVowelBinds(
  json: object
): Record<'aa' | 'ih' | 'ou' | 'ee' | 'oh', VrmBind[]> | null;

// The z-up atlases on the Visible Human Japanese male: Z-Anatomy
// (CC BY-SA 4.0) and BodyParts3D (CC BY 4.0), fetched just in time.
export interface Atlas {
  readonly name: string;
  readonly citation: string;
  readonly license: string;
}
type TriangleMesh = {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
};
type AtlasMesh = TriangleMesh & { name: string };
type AtlasRoles = Readonly<Record<string, (name: string) => boolean>>;
/** Height (mm) above the palatal vault where the palate bones are cut. */
export declare const PALATE_BONE_CUT: number;
/** Distance (mm) beside the midline where the bony palate is read. */
export declare const PALATE_SUTURE: number;
export declare const Z_ANATOMY_ATLAS: Atlas;
export declare const BODYPARTS3D_ATLAS: Atlas;
export declare const Z_ANATOMY_PARTS: AtlasRoles;
/** BodyParts3D 4.0 element file ids per role. */
export declare const BODYPARTS3D_FILES: Readonly<
  Record<string, readonly string[]>
>;
export declare const BODYPARTS3D_PARTS: AtlasRoles;
/** Meshes of a z-up atlas in the head frame, their faces kept outward. */
export declare function atlasToHeadFrame<T extends TriangleMesh>(
  meshes: T[]
): (T & { positions: Float64Array; indices: Uint32Array })[];
/** Triangles wholly at or below a height (y, mm). */
export declare function cutAbove<T extends TriangleMesh>(
  mesh: T,
  height: number
): T & { positions: Float64Array; indices: Uint32Array };
/** Staphylion and palatal vault of a bony palate (mm, head frame). */
export declare function bonyPalateKeyPoints(
  palate: TriangleMesh,
  midline: number,
  molarDepth: number
): { staphylion: number[]; palateVault: number[] };
export declare function atlasSource(
  atlas: Atlas,
  meshes: AtlasMesh[],
  roles: AtlasRoles
): AnatomySource;
export declare function zAnatomySource(meshes: AtlasMesh[]): AnatomySource;
export declare function bodyParts3dSource(meshes: AtlasMesh[]): AnatomySource;
/** A Wavefront OBJ as one triangle mesh. */
export declare function parseObj(text: string): {
  positions: Float64Array;
  indices: Uint32Array;
};
