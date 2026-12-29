import type {
  Emotion,
  GPUDeviceLike,
  HeadConfig,
  Mode,
  OutputMode,
  Phonation,
  Plan,
  RenderOptions,
  SourceName,
  SynthesizeOptions,
} from './index.js';
import type {
  EnclosureOptions,
  HeadPresetName,
  MicrophoneOptions,
} from './api-voice.js';
import type {
  AudioSamples,
  DecodedAudio,
  SampleEncoding,
} from './api-geometry.js';

// Head configuration
/** The parameter groups, in the order of the editor and of voice files. */
export type HeadGroup =
  | 'anatomy'
  | 'folds'
  | 'breathing'
  | 'articulation'
  | 'expression'
  | 'microphone';
/** Measures of tests/helpers/voice-measures.js (docs/VOICE-PARAMETERS.md). */
export type VoiceMeasure =
  | 'duration'
  | 'rms'
  | 'f0'
  | 'f0Range'
  | 'f0Rate'
  | 'hnr'
  | 'h1h2'
  | 'centroid'
  | 'f1'
  | 'f2'
  | 'f3'
  | 'bandwidth1'
  | 'noiseLevel'
  | 'nasalLevel'
  | 'reverb';
export interface HeadParameterEffect {
  /** The measure of the sound that moves from `min` to `max`. */
  measure: VoiceMeasure;
  /** 1: it rises, -1: it falls, 0: the model does not use the value yet. */
  sign: 1 | 0 | -1;
  /** Why a value with sign 0 does not move the sound. */
  note?: string;
  /** Utterance, tier, options and head values of the check, if not the default. */
  ipa?: string;
  tier?: string;
  options?: Record<string, unknown>;
  head?: HeadConfig;
  /** The two values compared, if not `min` and `max`. */
  values?: readonly [number, number];
}
export interface HeadParameter {
  key: string;
  label: string;
  group: HeadGroup;
  min: number;
  max: number;
  step: number;
  default: number;
  /** '1' for a plain number, 'x' for a factor. */
  unit: string;
  description: string;
  /** Citation of the default and the range, or `fitted: <experiment>`. */
  source: string;
  effect: Readonly<HeadParameterEffect>;
  /** Shown only with "Show all parameters" in the editor. */
  advanced: boolean;
}
export declare const HEAD_GROUPS: readonly HeadGroup[];
export declare const HEAD_PARAMETERS: readonly HeadParameter[];
export declare const DEFAULT_HEAD: Readonly<HeadConfig>;
export declare function normalizeHeadConfig(config?: HeadConfig): HeadConfig;
export declare function randomHeadConfig(
  seed: string | number,
  options?: { preset?: HeadPresetName }
): HeadConfig;
export declare function encodeHeadConfig(config: HeadConfig): string;
export declare function decodeHeadConfig(text: string): HeadConfig;
export declare function getHeadParameter(key: string): HeadParameter;
/** A seeded mulberry32 generator; save/restore read and set its 32-bit state. */
export interface Random {
  (): number;
  save(): number;
  restore(state: number): void;
}
export declare function createRandom(seed?: string | number): Random;
export declare function createSeed(): string;
export declare function hashSeed(value: string | number): number;

// Acoustics
export interface Solver {
  setShape(
    areas: ArrayLike<number>,
    velumArea: number,
    velumIndex?: number
  ): void;
  setNose(areas: ArrayLike<number>): void;
  /**
   * `noise` is the turbulence pressure (a dipole source) and `flow` the
   * burst transient of a stop (a flow source) at `noisePosition`.
   */
  step(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): number;
  /** Queue a step; its output comes with the next flushSteps. */
  queueStep?(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): void;
  flushSteps?(options?: { field?: boolean }): Promise<Float64Array>;
  /** Optional pressure snapshot for visualisation. */
  field?(): object;
  /**
   * The tract as the glottis sees it (issue 34): the wave arriving there
   * (pressure / rho c, a derivative as the source) and the area (cm²,
   * Infinity for a field solver). The object is reused.
   */
  glottalLoad?(): GlottalLoad;
  /** Reflection of the waves arriving at the glottis (1 under interaction). */
  setGlottalReflection?(reflection: number): void;
  reset(): void;
}
/** Wave arriving at the glottis and the tube area there. */
export interface GlottalLoad {
  incident: number;
  area: number;
}
export declare class VoiceRenderer {
  constructor(plan: Plan, options?: RenderOptions);
  readonly solver: Solver;
  readonly sampleRate: number;
  readonly duration: number;
  readonly done: boolean;
  readonly totalSamples: number;
  position: number;
  /** Air flow of the last control block (null before the first). */
  readonly airflow: AirflowState | null;
  /** Amplitude of the frication noise of the last control block. */
  readonly fricationAmplitude: number;
  /** Whether the folds and the tract interact (issue 34). */
  readonly interaction: boolean;
  /** The subglottal line under interaction, else null. */
  readonly subglottal: Subglottal | null;
  render(target: Float32Array): number;
  /** render() for solvers that queue their steps (the GPU solver). */
  renderAsync(
    target: Float32Array,
    options?: { field?: boolean }
  ): Promise<number>;
  /**
   * The glottis state (SOURCE_STATE.LENGTH values with the 'lf' source,
   * empty with the folds). The noise generators are not part of it.
   */
  saveSources(): Float64Array;
  /**
   * Take over the state `saveSources()` of another renderer of the same
   * utterance returned (issue 29). An empty array changes nothing.
   */
  restoreSources(state: ArrayLike<number>): void;
}
export declare function renderPlan(
  plan: Plan | import('./recognition/inversion.js').InvertedPlan,
  options?: RenderOptions
): Float32Array;
export declare function renderPlanAsync(
  plan: Plan | import('./recognition/inversion.js').InvertedPlan,
  options?: RenderOptions & { chunkSize?: number }
): Promise<Float32Array>;
/** Interface version of src/engine/voice-simulator.wasm (`vs_abi_version`). */
export declare const ENGINE_ABI_VERSION: number;
/** The Rust engine: the exports and the memory of the WebAssembly module. */
export interface EngineModule {
  exports: Record<string, (...args: number[]) => number>;
  memory: WebAssembly.Memory;
  abiVersion: number;
  /** Built with WebAssembly SIMD (`voice-simulator-simd.wasm`, issue 23). */
  simd: boolean;
  /**
   * Threads that step the 3D solver, the caller included: above 1 only for
   * the threads build (`voice-simulator-threads.wasm`, issue 24) with its
   * helper workers running.
   */
  threads: number;
  /** The helper workers of the threads build, else null. */
  pool: ThreadPool | null;
  /** End the helper workers (a no-op on one thread). Not during a render. */
  close(): void;
}
/** Helper workers of the threads build (issue 24). */
export interface ThreadPool {
  /** Threads in total, the caller included. */
  readonly size: number;
  /** Wake every helper into `vs_team_work(team, index)`. */
  run(team: number): void;
  /** End the workers and free their stacks. Not during a render. */
  close(): void;
}
/**
 * Start `count - 1` helper workers of the threads build on `memory`: a
 * module `Worker` in browsers, Bun and Deno, `node:worker_threads` in
 * Node.js. Each instantiates `module`, gets a 64 KiB stack from
 * `options.exports.vs_alloc` (the caller's instance) and sleeps in
 * `Atomics.wait` until `run(team)`. Rejects when a worker cannot start.
 * `loadEngineModule` with `threads` calls it.
 */
export declare function createThreadPool(
  module: WebAssembly.Module,
  memory: WebAssembly.Memory,
  count: number,
  options: {
    exports: Record<string, (...args: number[]) => number>;
    url?: URL | string;
  }
): Promise<ThreadPool>;
/**
 * Indices of the glottis state `saveSources()` returns (issue 29); RANDOM
 * is the state of its random generator, PARITY and PULSE_GAIN the double
 * pulsing of a creak, FALSETTO_SMOOTHED the falsetto low-pass and the
 * TILT_ values the memory of the spectral tilt filter of the effort.
 */
export declare const SOURCE_STATE: Readonly<{
  PHASE: 0;
  PERIOD: 1;
  JITTER: 2;
  SHIMMER: 3;
  SMOOTHED: 4;
  INTENSITY: 5;
  NOISE_MODULATION: 6;
  PULSE_TENSENESS: 7;
  RANDOM: 8;
  PARITY: 9;
  PULSE_GAIN: 10;
  FALSETTO_SMOOTHED: 11;
  TILT_INPUT: 12;
  TILT_MIDDLE: 13;
  TILT_OUTPUT: 14;
  LENGTH: 15;
}>;
/** Greatest common divisor of three sample rates (issue 29). */
export declare function switchGrid(a: number, b: number, c: number): number;
/** One tier switch of an AdaptiveStream. */
export interface StreamSwitch {
  /** Stream time (s) where the old tier stops: on the common grid. */
  at: number;
  from: number;
  level: number;
  /** 20 log10 of the gain matched over the crossfade. */
  gainDb: number;
  /** Correlation of the two tiers over the crossfade, 0 to 1. */
  r: number;
}
/** A renderer an AdaptiveStream drives. */
export interface StreamRenderer {
  readonly sampleRate: number;
  readonly totalSamples: number;
  readonly duration: number;
  readonly done: boolean;
  renderAsync(target: Float32Array, options?: object): Promise<number>;
  saveSources(): Float64Array;
  restoreSources(state: ArrayLike<number>): void;
}
export interface AdaptiveStreamOptions<R extends StreamRenderer> {
  /** A renderer of tier `level` with `extra` merged into its options. */
  createRenderer(level: number, extra: { startTime?: number }): R | Promise<R>;
  level: number;
  /** Output rate (Hz) whatever the tier. */
  streamRate: number;
  tiers?: readonly { sampleRate: number }[];
  /** Seconds the new tier renders before it is heard (default 0.03). */
  preroll?: number;
  /** Seconds of the crossfade (default 0.025). */
  overlap?: number;
  /** A room or an enclosure: longer preroll, the level only goes down. */
  room?: boolean;
  /** Options of every renderAsync call. */
  renderOptions?: object;
  /** Called after every piece (at most 256 samples) a renderer gives. */
  onRender?: (renderer: R) => void;
}
/**
 * One utterance at a fixed output rate whose audio tier can change while
 * it renders (issue 29): the new tier starts at a time on the common grid
 * of the three rates with the source state of the old one and takes over
 * after a level-matched crossfade. The length never changes.
 */
export declare class AdaptiveStream<R extends StreamRenderer = EngineRenderer> {
  static create<R extends StreamRenderer>(
    options: AdaptiveStreamOptions<R>
  ): Promise<AdaptiveStream<R>>;
  constructor(options: AdaptiveStreamOptions<R>);
  readonly ready: Promise<void>;
  readonly level: number;
  readonly streamRate: number;
  /** Stream samples written so far. */
  readonly position: number;
  readonly totalSamples: number;
  readonly done: boolean;
  /** The renderer that is heard. */
  readonly renderer: R;
  readonly switches: StreamSwitch[];
  /**
   * Ask for another tier; false (and nothing changes) during a switch, at
   * the same level, when the grid of the rates is below 20 Hz, or upwards
   * with `room`. A request too close to the end is dropped later.
   */
  setLevel(level: number): boolean;
  /** Fill `target` from `position` on; resolves to the samples written. */
  render(target: Float32Array): Promise<number>;
  close(): void;
}
/** Pages (64 KiB) of the shared memory of the threads build. */
export declare const THREAD_MEMORY: Readonly<{
  INITIAL: 512;
  MAXIMUM: 16384;
  PAGE_BYTES: 65536;
}>;
/** The most threads `threads: 'auto'` asks for. */
export declare const AUTO_THREADS_MAX: number;
/**
 * The thread count of the `threads` option: 1 by default, a positive
 * integer as given, `'auto'` = max(1, cores - 1), at most
 * AUTO_THREADS_MAX. Throws an Error for anything else.
 */
export declare function requestedThreads(threads?: number | 'auto'): number;
/**
 * Run `action` (a render call of renderer `handle`) with a thread team of
 * the engine's pool when there is one and the grid has at least
 * `minLinks` links (default THREAD_MIN_LINKS of the engine).
 */
export declare function withTeam<T>(
  module: EngineModule,
  handle: number,
  action: () => T,
  minLinks?: number
): { result: T; threads: number };
/**
 * Load the Rust engine (`npm run build:wasm` builds it). `source` is a
 * WebAssembly.Module, the bytes, a URL, or nothing for the files next to
 * the loader. Without a source, `simd: 'auto'` (the default) tries
 * `voice-simulator-simd.wasm` first and falls back to
 * `voice-simulator.wasm`, `false` loads only the scalar file and `true`
 * only the SIMD file; with a source, `true` (`false`) resolves to null when
 * it is not (is) a SIMD build. Resolves to null without WebAssembly,
 * without the file or when it does not compile; throws when its interface
 * version differs.
 *
 * `threads` (default 1; a positive integer, or `'auto'` for all cores but
 * one, at most AUTO_THREADS_MAX) asks for the threads build
 * `voice-simulator-threads.wasm` (issue 24) with `threads - 1` helper
 * workers. A request that cannot be met is never an error: without the
 * file, without cross-origin isolation (`crossOriginIsolated` false), without
 * SharedArrayBuffer, or when a worker cannot start, the engine loads as
 * without `threads` and `threads` of the result is 1. Call `close()` on the
 * result to end the workers.
 */
export declare function loadEngineModule(
  source?: WebAssembly.Module | BufferSource | URL | string | null,
  options?: { simd?: 'auto' | boolean; threads?: number | 'auto' }
): Promise<EngineModule | null>;
/**
 * loadEngineModule without a promise: reads and compiles synchronously
 * where `process.getBuiltinModule` exists (Node.js, Bun, Deno); elsewhere
 * (browsers) it returns undefined ("cannot tell without awaiting"). It
 * loads only the files without threads, so `threads` of its result is 1.
 */
export declare function loadEngineModuleSync(
  source?: WebAssembly.Module | BufferSource | URL | string | null,
  options?: { simd?: 'auto' | boolean; threads?: number | 'auto' }
): EngineModule | null | undefined;

// The engine choice: Rust by default, JavaScript as the fallback (issue 25)
/**
 * `'auto'` (Rust when it loads, else JavaScript), `'rust'` (an error when
 * it does not load) or `'js'` (never loads WebAssembly).
 */
export type EngineName = 'auto' | 'rust' | 'js';
/** The values of the `engine` option. */
export declare const ENGINE_NAMES: readonly EngineName[];
/** A short deterministic probe and its allowed numerical error. */
export interface EngineFeature {
  readonly id: string;
  readonly modules: readonly string[];
  readonly tolerance:
    | { readonly kind: 'samples'; readonly maxError: number }
    | { readonly kind: 'spectrum'; readonly maxDb: number };
  readonly probe: {
    readonly text?: string;
    readonly ipa?: string;
    readonly options: Readonly<SynthesizeOptions>;
  };
}
/** Frozen inventory of the JavaScript numerical engine. */
export declare const ENGINE_FEATURES: readonly EngineFeature[];
/** Modules intentionally kept in the JavaScript host, with reasons. */
export declare const JS_ONLY: readonly {
  readonly module: string;
  readonly reason: string;
}[];
/** Options of createEngine and getEngine. */
export interface EngineOptions {
  engine?: EngineName | Engine;
  /** A positive integer or `'auto'` (default 1). */
  threads?: number | 'auto';
  /** Default `'auto'`. */
  simd?: 'auto' | boolean;
  /** As for loadEngineModule; an engine from a source is not cached. */
  source?: WebAssembly.Module | BufferSource | URL | string | null;
}
/** A renderer of an engine: it says which engine renders and why. */
export type EngineRenderer = (VoiceRenderer | RustVoiceRenderer) & {
  /** The engine that renders this renderer. */
  engine: 'rust' | 'js';
  /** Why it is not Rust (null when it is, or when `'js'` was asked for). */
  fallbackReason: string | null;
};
/** A rendering engine: the Rust engine or the JavaScript renderer. */
export declare class Engine {
  constructor(settings: {
    name: 'rust' | 'js';
    requested: EngineName;
    module?: EngineModule | null;
    reason?: string | null;
    key?: string | null;
  });
  /** The engine that renders. */
  readonly name: 'rust' | 'js';
  /** The `engine` option it was created for. */
  readonly requested: EngineName;
  /** Whether the Rust engine was built with WebAssembly SIMD. */
  readonly simd: boolean;
  /**
   * Threads that can step the 3D solver: `threads` of its EngineModule
   * (the threads build with its helpers, issue 24), else 1.
   */
  readonly threads: number;
  /** Why the engine is JavaScript under `'auto'`, else null. */
  readonly reason: string | null;
  readonly module: EngineModule | null;
  /** Renderers handed to JavaScript because WebAssembly could not load. */
  readonly fallbacks: number;
  readonly fallbackReasons: readonly string[];
  /** Capabilities reported by the loaded engine. */
  features(): string[];
  /** Why options are unsupported, or null. No automatic render handoff. */
  supports(renderOptions?: RenderOptions): string | null;
  /**
   * A RustVoiceRenderer for Rust, or a VoiceRenderer for JavaScript. Free a Rust renderer with `free()`.
   */
  createRenderer(plan: Plan, renderOptions?: RenderOptions): EngineRenderer;
  /** Drop the engine and its cache entry, and end its helper threads. */
  close(): void;
}
/**
 * Load an engine, cached by `engine|threads|simd`. `'rust'` rejects with
 * an Error whose `code` is `'ENGINE_UNAVAILABLE'` when it does not load. An
 * engine object is returned as it is.
 */
export declare function createEngine(
  options?: EngineName | Engine | EngineOptions
): Promise<Engine>;
/**
 * createEngine without a promise: the cached engine, else a synchronous
 * load where the runtime allows it (Node.js, Bun, Deno). In browsers
 * `'auto'` gives JavaScript until `await createEngine()` has run.
 */
export declare function getEngine(
  options?: EngineName | Engine | EngineOptions
): Engine;
/**
 * VoiceRenderer with the waveguide, 2D or 3D solver on the Rust engine:
 * the same samples within parity class B, including folds and whisper.
 * Options the engine does not handle (custom solvers, WebGPU `device`,
 * `bandLimit <= 0`) throw an
 * Error with `code === 'ENGINE_UNSUPPORTED'`. With `'fdtd3d'` the voxel
 * model is `options.model`, or the one Fdtd3d builds from `dx`,
 * `microphone`, `enclosure`, `piriform` and `vallecula`. Call free() when
 * done.
 */
export declare class RustVoiceRenderer {
  constructor(
    module: EngineModule,
    plan: Plan,
    options?: RenderOptions & {
      /** Overrides THREAD_MIN_LINKS (0: a team for any grid). */
      threadMinLinks?: number;
    }
  );
  readonly sampleRate: number;
  readonly sections: number;
  readonly duration: number;
  readonly done: boolean;
  readonly totalSamples: number;
  position: number;
  /** Milliseconds spent preparing frames in JavaScript so far. */
  readonly prepareTime: number;
  /**
   * Threads that stepped the solver in the last render() call: above 1 only
   * on an engine of `threads` above 1 with a grid of at least
   * THREAD_MIN_LINKS links (or `threadMinLinks`).
   */
  readonly threads: number;
  render(target: Float32Array): number;
  renderAsync(target: Float32Array): Promise<number>;
  /** As VoiceRenderer.saveSources (`vs_renderer_sources_save`). */
  saveSources(): Float64Array;
  /** As VoiceRenderer.restoreSources (`vs_renderer_sources_restore`). */
  restoreSources(state: ArrayLike<number>): void;
  /**
   * Acoustic pressure per oral and nasal section; `cells` holds the 2D sheet
   * pressures. With `solver: 'fdtd3d'`,
   * `pressure` holds the pressure of every cell of the voxel model.
   */
  field(): {
    pressure: Float64Array;
    nose?: Float64Array;
    cells?: Float64Array;
  };
  /** Free the engine memory of this renderer. */
  free(): void;
}
/** renderPlan on the Rust engine. */
export declare function renderPlanRust(
  module: EngineModule,
  plan: Plan,
  options?: RenderOptions
): Float32Array;
/**
 * A job for `voice-simulator-cli render-job`: little-endian f64 values
 * `[config length, config..., model length, model..., frame count,
 * frames..., sample count]`; the model is the packed voxel model of the 3D
 * solver (its length in bytes, 0 for the waveguide).
 */
export declare function renderJob(
  plan: Plan,
  options?: RenderOptions
): {
  config: Float64Array;
  model: Uint8Array;
  frames: Float64Array;
  frameCount: number;
  samples: number;
  bytes: Uint8Array;
};
/** A WebGPU device for the 3D solver, or null without WebGPU. */
export declare function requestGpuDevice(options?: {
  gpu?: object;
}): Promise<GPUDeviceLike | null>;
/** The adapter a device runs on (`device.adapterInfo`), or null. */
export interface GpuDeviceInfo {
  description: string;
  vendor: string;
  architecture: string;
  /** `adapterInfo.isFallbackAdapter`: a software adapter. */
  fallback: boolean;
}
export declare function describeGpuDevice(
  device: GPUDeviceLike | null | undefined
): GpuDeviceInfo | null;
export declare class FdtdGpu {
  constructor(solver: Fdtd3d, device: GPUDeviceLike);
  readonly workgroup: number;
  queue(force: number, inject: number): void;
  flush(options?: { field?: boolean }): Promise<Float64Array>;
  reset(): void;
  destroy(): void;
}
export declare function registerSolver(
  name: string,
  factory: (options: object) => Solver
): void;
export declare class Waveguide implements Solver {
  constructor(options?: {
    sections?: number;
    noseSections?: number;
    head?: HeadConfig;
    /** `false` leaves out the piriform fossae side branch. */
    piriform?: boolean;
    /**
     * Boundary-layer loss in units of a round tube's viscothermal loss
     * (LOSS_SHAPE, 1.3).
     */
    lossShape?: number;
    /** Groups of tract sections sharing one loss filter (LOSS_STAGES). */
    lossStages?: number;
    /** Radiation load: 1 a piston in a baffle, 0 a free pipe end. */
    baffle?: number;
    /** `false` makes the tract walls rigid. */
    walls?: boolean;
  });
  setShape(
    areas: ArrayLike<number>,
    velumArea: number,
    velumIndex?: number
  ): void;
  setNose(areas: ArrayLike<number>): void;
  step(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): number;
  /** Pressure per tract and nose section, for visualisation. */
  field(): { pressure: Float64Array; nose: Float64Array };
  reset(): void;
}
/** Cell size of the 2D sheet (cm). */
export declare const SHEET_DX: number;
/** Courant number of the 2D solver. */
export declare const COURANT_2D: number;
/** Midsagittal sheet of the tract: cell depths and column areas. */
export interface Sheet {
  dx: number;
  columns: number;
  rows: number;
  /** Rest tract length of the grid (cm). */
  length: number;
  /** Depth per cell (cm), index column * rows + row; 0 is a wall. */
  h: Float64Array;
  /** Cross-sectional area per column (cm²). */
  areas: Float64Array;
  lipArea: number;
  velumColumn: number;
}
/** Build the 2D sheet of a head (cell size dx, default SHEET_DX). */
export declare function buildSheet(
  head?: HeadConfig,
  options?: { dx?: number }
): Sheet;
/**
 * 2D FDTD solver on the midsagittal sheet of the tract, with a depth per
 * cell; the nose, the piriform fossae and the vallecula are 1D lines.
 */
export declare class Fdtd2d implements Solver {
  constructor(options?: {
    head?: HeadConfig;
    /** Cell size (cm), default SHEET_DX. */
    dx?: number;
    sheet?: Sheet;
    /** `false` leaves out the piriform fossae. */
    piriform?: boolean;
    /** `false` leaves out the vallecula. */
    vallecula?: boolean;
  });
  readonly columns: number;
  readonly rows: number;
  readonly sheet: Sheet;
  /**
   * Seconds per step; with a shape the grid runs slower by its length over
   * the rest length so the formants follow the tract length.
   */
  stepDuration(shape?: { length?: number }): number;
  /** Tract length (cm) for the lip and nostril loads. */
  setLength(length: number): void;
  setShape(
    areas: ArrayLike<number>,
    velumArea: number,
    velumIndex?: number,
    teeth?: { gap: number } | null,
    shape?: object
  ): void;
  /** Set the cell depths directly (cm, index column * rows + row). */
  setDepths(depths: ArrayLike<number>): void;
  setNose(areas: ArrayLike<number>): void;
  /** `flow`, the burst transient, enters the noise plane without its DC. */
  step(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): number;
  queueStep(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): void;
  flushSteps(): Promise<Float64Array>;
  /** Pressure per column, per nose section and per cell. */
  field(): { pressure: Float64Array; nose: Float64Array; cells: Float64Array };
  reset(): void;
}
export declare class Fdtd3d implements Solver {
  constructor(options?: {
    head?: HeadConfig;
    dx?: number;
    /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
    openingDetail?: 1 | 5 | 10;
    model?: object;
    output?: OutputMode;
    microphone?: MicrophoneOptions;
    enclosure?: EnclosureOptions;
    kernel?: 'wasm' | 'js';
    /** Run the step loop on this WebGPU device (queueStep/flushSteps). */
    device?: GPUDeviceLike;
    /** `false` leaves out the piriform fossae. */
    piriform?: boolean;
    /** `false` leaves out the vallecula. */
    vallecula?: boolean;
    /**
     * The source plane goes where the tract is `shape.length / lengthScale`
     * cm long (default 1; voice.js passes the mean length ratio of the 3D
     * vowel table, about 0.84).
     */
    lengthScale?: number;
  });
  /** The GPU step loop, with a `device`. */
  readonly gpu: FdtdGpu | null;
  /** Whole cells the source plane sits above the rest glottis. */
  readonly rise: number;
  /** Length (cm) from the source plane to the lips. */
  readonly activeLength: number;
  /** Distance of the receiver from the lips (cm), with a microphone. */
  readonly microphoneDistance?: number;
  /** True when the grid contains the enclosure walls. */
  readonly simulatesEnclosure: boolean;
  /**
   * Seconds per step; with a shape the grid runs slower by its length over
   * the active length (under half a cell apart once setShape has placed
   * the source plane for it).
   */
  stepDuration(shape?: { length?: number }): number;
  /**
   * With `shape`, the source plane moves to the whole cell of the voxel
   * tract (which goes on below the glottis by a quarter of its length)
   * nearest to its length, with a hysteresis of 0.15 cells, and the areas
   * map onto the part between the source plane and the lips.
   */
  setShape(
    areas: ArrayLike<number>,
    velumArea: number,
    velumIndex?: number,
    teeth?: { gap: number } | null,
    shape?: { length?: number }
  ): void;
  setNose(areas: ArrayLike<number>): void;
  step(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): number;
  queueStep(
    glottalFlow: number,
    noisePosition: number,
    noise: number,
    flow?: number
  ): void;
  /** With `field` on the GPU, field() holds the RMS over these steps. */
  flushSteps(options?: { field?: boolean }): Promise<Float64Array>;
  /** Pressure field for visualisation. */
  field(): {
    positions: Float32Array;
    pressure: Float64Array;
    kinds: Uint8Array;
  };
  reset(): void;
}
export declare function buildVoxelModel(
  head: HeadConfig,
  options?: {
    dx?: number;
    /** Subdivisions per axis for 3D tract openings (5 at dx ≤ 0.5 cm, else 1). */
    openingDetail?: 1 | 5 | 10;
    radiationRadius?: number;
    enclosure?: EnclosureOptions;
    /** `false` leaves out the piriform fossae. */
    piriform?: boolean;
    /** `false` leaves out the vallecula. */
    vallecula?: boolean;
  }
): object;
/** Options of the LF glottal source. */
export interface GlottisOptions {
  seed?: string | number;
  tenseness?: number;
  breathiness?: number;
  /** Standard deviation of the period (%). */
  jitter?: number;
  /** Standard deviation of the amplitude (%). */
  shimmer?: number;
  aspirationLevel?: number;
  /** Area of the glottal chink (mm²). */
  chink?: number;
  /** Lung pressure (Pa) used when the control gives none (default 800). */
  lungPressure?: number;
}
/** Control channels of one Glottis.step. */
export interface GlottisControl {
  f0: number;
  voicing: number;
  aspiration: number;
  closure: number;
  loudness: number;
  /** Lung pressure (Pa); default the option times loudness^(2/3). */
  lungPressure?: number;
  /**
   * Relative turbulence strength at the glottis from the air flow; without
   * it the glottis assumes an open tract at `lungPressure`.
   */
  aspirationStrength?: number;
  /** Pressure in the mouth (dyn/cm²); the LF source does not use it. */
  oralPressure?: number;
  /** Vocal effort (dB). */
  effort?: number;
  /** Offset of the LF tenseness (positive pressed, negative lax). */
  tension?: number;
  /** Phonation channels 0 … 1 (issue 54). */
  breath?: number;
  creak?: number;
  falsetto?: number;
  harsh?: number;
  /**
   * Whisper 0 … 1 (the plan channel `whisper`, issue 53): the voiced part
   * is multiplied by `1 - whisper` (at 1 no pulses, the phase stands
   * still) and the noise of a half-open glottis is added.
   */
  whisper?: number;
  /** Noise sample of the whisper source; default the `noise` argument. */
  whisperNoise?: number;
  /** Closure of the mouth 0 … 1: a voiced stop closure halves the whisper. */
  stopClosure?: number;
  /** Frication of the mouth 0 … 1: weakens the whisper of a fricative. */
  fricative?: number;
}
/** Breath noise per 10 mm² of glottal chink. */
export declare const CHINK_NOISE: number;
/** Breath noise: BREATH_GAIN * breathiness ** BREATH_EXPONENT. */
export declare const BREATH_GAIN: number;
export declare const BREATH_EXPONENT: number;
/** Lowest f0 (Hz) of a glottal period (20). */
export declare const MIN_F0: number;
/** Source constants of the phonation channels (issue 54). */
export declare const PHONATION_SOURCE: Readonly<{
  creakSemitones: number;
  creakFloor: number;
  creakJitter: number;
  creakPulseGain: number;
  creakPulseLength: number;
  falsettoSemitones: number;
  falsettoDecibels: number;
  falsettoCorner: number;
  harshJitter: number;
  harshShimmer: number;
  harshBreath: number;
  breathNoise: number;
}>;
/** f0 shifted by -12 st of creak (not below 25 Hz) and +12 st of falsetto. */
export declare function phonationF0(
  f0: number,
  creak: number,
  falsetto: number
): number;
/** Breathiness of the noise: head value plus 0.6 (breath + 0.3 harsh). */
export declare function noiseBreathiness(
  breathiness: number,
  breath?: number,
  harsh?: number
): number;
export type PhonationType =
  | 'breathy'
  | 'lax'
  | 'pressed'
  | 'creaky'
  | 'falsetto'
  | 'harsh';
/** Source channels of a phonation type at degree 1. */
export interface PhonationTarget {
  rd: number;
  breath?: number;
  creak?: number;
  falsetto?: number;
  harsh?: number;
}
/** Rd and channels of each phonation type at degree 1 (issue 54). */
export declare const PHONATION: Readonly<
  Record<PhonationType, Readonly<PhonationTarget>>
>;
/** 'breath', 'creak', 'falsetto', 'harsh'. */
export declare const PHONATION_CHANNELS: readonly string[];
/** Degree of a segment written with a̤ or a̰ (0.67). */
export declare const SEGMENT_DEGREE: number;
/** Rd of the speaker's own voice (3 (1 - tenseness) plus the breathiness). */
export declare function voiceRd(head?: HeadConfig): number;
/** Source channels of a mode (and token) for a head. */
export declare function phonationChannels(
  mode: Mode | null | undefined,
  token: object | null | undefined,
  head?: HeadConfig
): {
  tension: number;
  breath: number;
  creak: number;
  falsetto: number;
  harsh: number;
};
// Emotions and attitudes (issue 55, docs/markup.md#emotions-and-attitudes)
/** A row of EMOTION_PRESETS: the changes at intensity 1. */
export interface EmotionPreset {
  /** Pitch shift in semitones. */
  pitch: number;
  /** Factor on the pitch movements. */
  range: number;
  /** Speech rate factor. */
  rate: number;
  /** Vocal effort 0 … 1 (0.5 normal). */
  effort: number;
  /** Degrees of the phonation types; `tension` -1 (lax) … 1 (pressed). */
  phonation: Readonly<Partial<Phonation>>;
  /** Factor on every pause inside the span. */
  pauses: number;
  /** Vowels away from [ə] (> 0) or towards it (< 0). */
  precision: number;
  /** Lip spreading 0 … 1. */
  smile: number;
  /** Pitch movement (st/s) inside each primary-stressed vowel. */
  glide: number;
  /** Pitch movement (st/s) on the last vowel of the span. */
  finalRise: number;
  /** Factor on the primary-stressed vowels. */
  stressLength: number;
  /** Extra jitter in percent (realised as harsh voice). */
  jitter: number;
  arousal: number;
  valence: number;
  dominance: number;
  /** Where arousal, valence and dominance come from. */
  coordinates: string;
  /** Where the row comes from, e.g. 'Burkhardt & Sendlmeier 2000'. */
  source: string;
  /** Whether listeners recognised the row in a published study. */
  verified: boolean;
}
/** The changes of an emotion (`emotionChanges`). */
export type EmotionChanges = Omit<
  EmotionPreset,
  'arousal' | 'valence' | 'dominance' | 'coordinates' | 'source' | 'verified'
> & { phonation: Partial<Phonation> };
/**
 * The twelve presets: neutral, angry, happy, sad, afraid, bored,
 * surprised, disgusted, tender, sarcastic, confident, hesitant.
 */
export declare const EMOTION_PRESETS: Readonly<
  Record<string, Readonly<EmotionPreset>>
>;
/** Limit of a glide or final rise in semitones (3). */
export declare const GLIDE_LIMIT: number;
/** Vowel spreading per unit of precision above (0.3) and below (0.2) 0. */
export declare const PRECISION: Readonly<{ up: number; down: number }>;
/** Lip changes of smile 1: rounding -0.3 and retraction 1.2 cm. */
export declare const SMILE: Readonly<{ rounding: number; retraction: number }>;
/** Time a pitch rise of d st needs: base + perSemitone · d seconds. */
export declare const RISE_TIME: Readonly<{ base: number; perSemitone: number }>;
/**
 * What an emotion changes: a named preset at its intensity (1 when not
 * given), or the rules of arousal, valence and dominance for 'neutral'.
 */
export declare function emotionChanges(
  emotion?: string | Partial<Emotion>
): EmotionChanges;
/** Whether an emotion changes nothing (neutral at the origin, or intensity 0). */
export declare function isNeutralEmotion(
  emotion: Partial<Emotion> | null | undefined
): boolean;
/**
 * The mode with its emotion realised as an outer span; the same object
 * when the emotion changes nothing.
 */
export declare function realiseEmotion<T extends Mode | null | undefined>(
  mode: T
): T extends Mode
  ? Mode & {
      emotionPitch?: number;
      emotionRange?: number;
      emotionEffort?: number;
      pauses?: number;
      stressLength?: number;
      glide?: number;
      finalRise?: number;
      precision?: number;
      smile?: number;
    }
  : T;
/** Release of a breathy-voiced stop (bʱ dʱ ɖʱ ɡʱ dʒʱ). */
export declare const BREATHY_RELEASE: Readonly<{
  duration: number;
  rd: number;
  breath: number;
  pitch: number;
}>;
/** Onset (0.8) and width (0.1) of the phrase-final creak, times the pitch. */
export declare const FINAL_CREAK: Readonly<{ onset: number; width: number }>;
/** Creak of `finalCreak` at f0 (Hz) for a speaker pitch (Hz). */
export declare function finalCreakAmount(
  f0: number,
  pitch: number,
  finalCreak: number
): number;
export declare class Glottis {
  constructor(options?: GlottisOptions);
  step(dt: number, control: GlottisControl, noise: number): number;
  /** Tenseness of the running period. */
  pulseTenseness: number;
  /** The SOURCE_STATE.LENGTH values in the order of SOURCE_STATE. */
  saveState(): Float64Array;
  /** Set what saveState returned and rebuild the pulse shape. */
  restoreState(state: ArrayLike<number>): void;
}
/** One step of Aerodynamics (cgs: cm², cm³/s, dyn/cm²). */
export interface AirflowState {
  flow: number;
  /** cm³/s² */
  flowDerivative: number;
  /** Pressure in the mouth. */
  oralPressure: number;
  glottalDrop: number;
  constrictionDrop: number;
}
/**
 * Air flow through the glottis and the narrowest place of the mouth in
 * series; the mouth pressure follows its steady state with the lag of the
 * oral compliance.
 */
export declare class Aerodynamics {
  constructor(options?: { compliance?: number });
  compliance: number;
  oralPressure: number;
  flow: number;
  reset(): void;
  step(
    dt: number,
    lungPressure: number,
    glottalArea: number,
    constrictionArea: number
  ): AirflowState;
}
/** cm⁵/dyn */
export declare const ORAL_COMPLIANCE: number;
/** cm²/s */
export declare const VISCOSITY: number;
export declare const RE_CRITICAL: number;
/** Glottal areas (cm²) of modal voicing, an open glottis, a breathy voice. */
export declare const GLOTTIS_VOICED: number;
export declare const GLOTTIS_OPEN: number;
export declare const GLOTTIS_BREATHY: number;
export declare const REFERENCE_LUNG_PRESSURE: number;
export declare const REFERENCE_GLOTTIS: number;
export declare const REFERENCE_CONSTRICTION: number;
/** Units of the relative frication and aspiration strengths. */
export declare const FRICATION_REFERENCE: number;
export declare const ASPIRATION_REFERENCE: number;
export declare function reynolds(flow: number, area: number): number;
/** dp^1.5 A^0.5, gated by the Reynolds number. */
export declare function sourceStrength(
  dp: number,
  area: number,
  flow: number
): number;
export declare function steadyFlow(
  lungPressure: number,
  glottalArea: number,
  constrictionArea: number
): { oralPressure: number; flow: number };
export declare function openTractStrength(
  lungPressure: number,
  glottalArea: number
): number;
export declare function glottalArea(
  control: { voicing: number; aspiration: number; closure?: number },
  breathiness?: number,
  chink?: number
): number;
/**
 * 1 - exp(-x) of a first-order lag over x time constants, as a rational
 * function that gives the same bits on every runtime.
 */
export declare function lagFactor(x: number): number;
/** Amplitude of the frication noise at relative strength 1. */
export declare const FRICATION_GAIN: number;
/** Wall source against the obstacle source of a sibilant (-15 dB). */
export declare const WALL_SOURCE: number;
export declare const STROUHAL: number;
/** Gain of the burst transient (flow derivative to flow source). */
export declare const TRANSIENT_GAIN: number;
/** Peak frequency (Hz, 500 to 6000) of the noise of a jet. */
export declare function strouhalFrequency(flow: number, area: number): number;
export declare const DEFAULT_SOURCE: SourceName;
/** Source-tract interaction of VoiceRenderer when none is asked for. */
export declare const DEFAULT_INTERACTION: boolean;
/** Pressure coefficient k_t of the glottis (Bernoulli plus exit loss). */
export declare const GLOTTAL_PRESSURE_COEFFICIENT: number;
/** Corner (Hz) of the leaky integrator of IncidentPressure. */
export declare const PRESSURE_CORNER: number;
/**
 * Glottal flow (cm³/s) of the interactive source (Titze 2008) through an
 * area `a` (cm²) between tubes of areas A_s and A_e (cm², Infinity for
 * none) at the drive D = (P_L - P_o) / 2 + p_s - p_e (dyn/cm²).
 */
export declare function interactiveFlow(
  a: number,
  subglottalArea: number,
  supraglottalArea: number,
  drive: number
): number;
/** Leaky integrator from incident waves (derivatives) to pressure. */
export declare class IncidentPressure {
  constructor();
  /** Pressure (dyn/cm²) after the step of a wave (pressure / rho c). */
  step(wave: number, dt: number): number;
  readonly pressure: number;
  reset(): void;
}
/** Trachea length (cm) and area (cm²) at a 16.5 cm vocal tract. */
export declare const TRACHEA_LENGTH: number;
export declare const TRACHEA_AREA: number;
/** Bronchi length (cm) and the area (cm²) they widen to. */
export declare const BRONCHI_LENGTH: number;
export declare const BRONCHI_AREA: number;
/** Wall loss of the subglottal tract relative to the vocal tract. */
export declare const SUBGLOTTAL_LOSS: number;
/** The subglottal line runs this many times slower than the tract. */
export declare const SUBGLOTTAL_DECIMATION: number;
/** Lengths (cm) and the area (cm²) at a distance below the glottis. */
export declare function subglottalShape(head?: HeadConfig): {
  trachea: number;
  bronchi: number;
  length: number;
  area(distance: number): number;
};
/** The trachea and bronchi as a Kelly-Lochbaum line (issue 34). */
export declare class Subglottal {
  constructor(head?: HeadConfig, dt?: number);
  /** Set the step (s) of the tract solver. */
  configure(dt: number): void;
  /** Advance one tract step with the flow (derivative) entering it. */
  step(flowIn: number): void;
  /** Wave arriving at the glottis from below (pressure / rho c). */
  readonly incident: number;
  /** Area (cm²) at the glottis. */
  readonly area: number;
  reset(): void;
}
/** Controls of one VocalFolds step (pressure in Pa). */
export interface FoldControl {
  voicing: number;
  aspiration: number;
  closure: number;
  loudness: number;
  lungPressure: number;
  adduction: number;
  foldTension: number;
  /** Relative turbulence strength at the glottis from the air flow. */
  aspirationStrength?: number;
  /** Mean pressure above the glottis (dyn/cm²), used with a load. */
  oralPressure?: number;
}
/** Pressure (dyn/cm²) and area (cm², Infinity for none) of a tube end. */
export interface FoldLoadSide {
  pressure: number;
  area: number;
}
/** Waves arriving at the glottis from below and above (interaction). */
export interface FoldLoad {
  below: FoldLoadSide;
  above: FoldLoadSide;
}
/**
 * Two-mass model of the vocal folds (Steinecke and Herzel 1995) driven by
 * the lung pressure; `step` returns the scaled flow derivative.
 */
export declare class VocalFolds {
  constructor(options?: {
    breathiness?: number;
    aspirationLevel?: number;
    foldLength?: number;
    foldMass?: number;
    foldStiffness?: number;
    foldDamping?: number;
    /** Inner step rate (Hz, default FOLD_RATE). */
    rate?: number;
  });
  /**
   * Advance by dt (s); with a `load` the flow solves the interaction
   * equation of Titze (2008) (interactiveFlow) and the forces use the
   * pressures below and above the glottis.
   */
  step(
    dt: number,
    control: FoldControl,
    noise: number,
    load?: FoldLoad
  ): number;
  reset(): void;
  /** Glottal flow after the last step (cm³/s). */
  readonly flow: number;
  /** Area between the folds after the last step (cm²). */
  area: number;
  /** Low-passed `area` (MEAN_AREA_STAGES stages of MEAN_AREA_TIME), zero under a glottal closure (cm²). */
  meanArea: number;
  intensity: number;
  noiseModulation: number;
}
export declare const FOLD_RATE: number;
/** Time constant (s) of each stage of VocalFolds.meanArea. */
export declare const MEAN_AREA_TIME: number;
/** One-pole stages of VocalFolds.meanArea. */
export declare const MEAN_AREA_STAGES: number;
export declare const FOLDS_FLOW_SCALE: number;
export declare const MIN_FOLD_TENSION: number;
export declare const MAX_FOLD_TENSION: number;
/** [adduction, rest area in cm²] pairs. */
export declare const ADDUCTION_TABLE: ReadonlyArray<readonly [number, number]>;
/** Rest area of the glottis (cm²) for an adduction from 0 to 1. */
export declare function restArea(adduction: number): number;
/** Pitch (Hz) of a flow from its upward crossings of the mean. */
export declare function flowPitch(
  flow: ArrayLike<number>,
  sampleRate: number
): number;
/** Simulated pitch (Hz) of the folds at a lung pressure (Pa) and tension. */
export declare function foldPitch(
  pressure: number,
  tension: number,
  head?: HeadConfig,
  options?: {
    duration?: number;
    window?: number;
    adduction?: number;
    rate?: number;
  }
): number;
/** Fold tension Q that gives `f0` (Hz) at a lung pressure (Pa) for a head. */
export declare function tensionForPitch(
  f0: number,
  lungPressure: number,
  head?: HeadConfig
): number;
/** Side branch of a tube: a blind tube, or a Helmholtz resonator with `volume`. */
export interface TubeBranch {
  /** Section in front of which the branch joins. */
  index: number;
  /** cm² */
  area: number;
  /** cm */
  length: number;
  /** cm³ of the cavity behind the neck. */
  volume?: number;
  loss?: number;
}
/** Chain-matrix tube model options (tubeFormants and tubeSpectrum). */
export interface TubeOptions {
  /** Wall loss, mass, resistance and stiffness of the head (losses.js). */
  head?: HeadConfig;
  /**
   * Constant loss coefficient: the loss sqrt(f / area) of earlier
   * versions instead of the viscothermal loss.
   */
  loss?: number;
  /** Viscothermal loss in units of a round tube's (LOSS_SHAPE). */
  lossShape?: number;
  /** `false` makes the walls rigid. */
  walls?: boolean;
  /** Radiation load: 1 a piston in a baffle, 0 a free pipe end. */
  baffle?: number;
  /** `false` leaves out the constriction loss of the waveguide. */
  constriction?: boolean;
  branches?: TubeBranch[];
  /**
   * Nasal tract joined in front of section `velumIndex` through a port of
   * `velumArea` cm² that replaces its first section, radiating from the
   * nostrils.
   */
  nose?: {
    areas: ArrayLike<number>;
    length: number;
    velumArea: number;
    velumIndex: number;
    loss?: number;
    branches?: TubeBranch[];
  };
  /**
   * Radiated flow with a nose: lips plus nostrils (default) or either;
   * 'pressure' is the pressure in section `probe` (no nose).
   */
  output?: 'both' | 'lips' | 'nostrils' | 'pressure';
  probe?: number;
  /** Frequency step (Hz) of the spectrum. */
  step?: number;
  maxFrequency?: number;
  /** Number of formants. */
  count?: number;
}

export interface TubeOptions {
  lod?: number;
  head?: HeadConfig;
  /** Lateral and midsagittal semi-axes (cm) of a section. */
  axes?: (area: number, position: number) => number[];
}

export declare function tubeFormants(
  areas: ArrayLike<number>,
  length: number,
  options?: TubeOptions
): number[];
export declare function tubeSpectrum(
  areas: ArrayLike<number>,
  length: number,
  options?: TubeOptions
): { frequencies: Float64Array; magnitudes: Float64Array };
/** Viscothermal loss of the tract walls in units of a round tube's. */
export declare const LOSS_SHAPE: number;
/** Groups of waveguide sections that share one loss filter and wall. */
export declare const LOSS_STAGES: number;
/** Radiation load between a free pipe end (0) and a piston in a baffle (1). */
export declare const RADIATION_BAFFLE: number;
/**
 * Formant bandwidth (Hz) at `frequency` after Hawks & Miller (1995), for a
 * fundamental `f0` (132 Hz).
 */
export declare function publishedBandwidth(
  frequency: number,
  f0?: number
): number;
/**
 * Viscothermal loss (nepers per cm) of a tube of `area` cm² at
 * `frequency`, times `shape` (1 for a round tube).
 */
export declare function viscothermalLoss(
  frequency: number,
  area: number,
  shape?: number
): number;
/** Magnitude spectrum of an impulse response on a regular grid (Goertzel). */
export declare function impulseSpectrum(
  response: ArrayLike<number>,
  sampleRate: number,
  options?: { from?: number; to?: number; step?: number }
): { frequencies: Float64Array; magnitudes: Float64Array };
/** Peaks of a magnitude spectrum above `from` Hz and their -3 dB widths. */
export declare function resonances(
  spectrum: { frequencies: ArrayLike<number>; magnitudes: ArrayLike<number> },
  options?: { count?: number; from?: number }
): { frequency: number; bandwidth: number }[];
export declare function estimateFormants(
  samples: Float32Array,
  sampleRate: number,
  options?: object
): number[];
export declare function estimatePitch(
  samples: Float32Array,
  sampleRate: number,
  options?: object
): number;
/** A shorter lag that scores at least this share of the best one is the period. */
export declare const SUBHARMONIC_TOLERANCE: number;
export declare function rms(
  samples: ArrayLike<number>,
  start?: number,
  end?: number
): number;
/** Peak frequencies (Hz) of the magnitude spectrum of an impulse response. */
export declare function spectralPeaks(
  response: ArrayLike<number>,
  sampleRate: number,
  options?: { from?: number; to?: number; step?: number; floor?: number }
): number[];

// Recognition front end (issue 58): analysis frames of a recording or a
// stream; see src/recognition/frontend.d.ts.
export { createFft, type Fft } from './recognition/fft.js';
export {
  lpcAutocorrelation,
  lpcBurg,
  lpcCovariance,
  lpcLevel,
  predictorFromReflection,
  type LpcArray,
  type LpcMethod,
} from './recognition/lpc.js';
export {
  FRONTEND_DEFAULTS,
  analyzeFrames,
  createFrameAnalyzer,
  workingRate,
  type FrameAnalyzer,
  type FrameSet,
  type FrameStage,
  type FrontendOptions,
} from './recognition/frontend.js';
// Pitch and voicing tracker (issue 59); see src/recognition/pitch.d.ts.
export {
  PITCH_DEFAULTS,
  createPitchTracker,
  jitterToHead,
  trackPitch,
  type PitchOptions,
  type PitchTrack,
  type PitchTracker,
} from './recognition/pitch.js';
// Formant tracker (issue 60); see src/recognition/formants.d.ts.
export {
  FORMANT_DEFAULTS,
  NASAL_BAND_DROP,
  NASAL_HIGH_DROP,
  NASAL_RATIO,
  createFormantTracker,
  tractLengthFromFormants,
  trackFormants,
  type FormantOptions,
  type FormantTrack,
  type FormantTracker,
} from './recognition/formants.js';

// Audio files
export declare function encodeWav(
  samples: AudioSamples,
  sampleRate: number,
  options?: SampleEncoding
): Uint8Array;
export declare function decodeWav(bytes: Uint8Array): DecodedAudio;
export declare function wavHeader(
  sampleRate: number,
  dataLength?: number,
  channels?: number,
  options?: SampleEncoding
): Uint8Array;
