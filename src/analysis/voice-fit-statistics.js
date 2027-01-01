/** Fixed-memory sufficient statistics for voice fitting. Unlicense, issue 63. */
import { measure } from '../recognition/profile.js';
import { analyzeOwnedFrames } from '../recognition/frontend.js';
import { withFrameStorage } from '../recognition/frame-storage.js';
import { trackPitch, jitterToHead } from '../recognition/pitch.js';
import { trackBatchFormants } from '../recognition/formants.js';
import { inverseFilter } from '../recognition/inverse-filter.js';
import {
  HEAD_PARAMETERS,
  DEFAULT_HEAD,
  normalizeHeadConfig,
} from '../head-config.js';
import { prepareLegacyVoice, sliceVoiceSamples } from './voice-features.js';
import {
  transcriptSpeechRate,
  transcriptPitchRange,
  transcriptPitch,
} from './voice-fit-transcript.js';
import {
  PITCH_RANGE_FACTOR,
  DEFAULT_SYLLABLE_RATE,
  TEXT_TRACT,
  TEXT_SYLLABLE_RATIO,
} from './voice-fit-calibration.js';
import { cppBreathiness, rdTenseness } from './voice-fit-tables.js';
import {
  countNuclei,
  emptyNuclei,
  totalNuclei,
  validNuclei,
} from './voice-fit-nuclei.js';
export { tableInverse } from './voice-fit-tables.js';

export const HISTOGRAMS = Object.freeze({
  f0: [0, 192, 1], // indices are quarter semitones above 50 Hz
  dF: [600, 2000, 5],
  rd: [0, 3, 0.05],
  hnr: [-40, 60, 0.5],
  cpp: [-10, 30, 0.01], // the breathiness table spans 0.6 to 4.9 dB
  h1h2Source: [-60, 80, 0.5],
  h1h2: [-60, 80, 0.5],
  f1: [0, 2000, 5],
  f2: [0, 4000, 5],
  f3: [0, 6000, 5],
  f4: [0, 8000, 5],
});
export function emptyState() {
  return {
    version: 1,
    histograms: Object.fromEntries(
      Object.entries(HISTOGRAMS).map(([k, [a, b, d]]) => [
        k,
        Array(Math.round((b - a) / d) + 1).fill(0),
      ])
    ),
    duration: 0,
    voicedSeconds: 0,
    speechSeconds: 0,
    nuclei: 0,
    landmarks: emptyNuclei(),
    voicedFrames: 0,
    mel: Array(24).fill(0),
    tilt: 0,
    diagnostics: { hnr: 0, h1h2: 0, frames: 0 },
    perturbation: {
      periods: 0,
      period: 0,
      amplitude: 0,
      pairs: 0,
      periodDiff: 0,
      amplitudeDiff: 0,
    },
  };
}
const nonnegativeStateFields = [
  'duration',
  'voicedSeconds',
  'speechSeconds',
  'nuclei',
  'voicedFrames',
];
const diagnosticFields = ['hnr', 'h1h2', 'frames'];
const perturbationFields = [
  'periods',
  'period',
  'amplitude',
  'pairs',
  'periodDiff',
  'amplitudeDiff',
];
function fieldsOf(state, fields) {
  return Object.fromEntries(fields.map((key) => [key, state[key]]));
}
export function copyState(state) {
  if (!state) {
    return emptyState();
  }
  const copy = JSON.parse(JSON.stringify(state));
  if (
    copy.version !== 1 ||
    Object.entries(HISTOGRAMS).some(
      ([key, [min, max, step]]) =>
        copy.histograms?.[key]?.length !== Math.round((max - min) / step) + 1 ||
        copy.histograms[key].some((n) => !Number.isFinite(n) || n < 0)
    ) ||
    nonnegativeStateFields.some(
      (key) => !Number.isFinite(copy[key]) || copy[key] < 0
    ) ||
    !validNuclei(copy.landmarks) ||
    copy.mel?.length !== 24 ||
    copy.mel.some((v) => !Number.isFinite(v)) ||
    !Number.isFinite(copy.tilt) ||
    !diagnosticFields.every((key) =>
      Number.isFinite(copy.diagnostics?.[key])
    ) ||
    copy.diagnostics.frames < 0 ||
    perturbationFields.some(
      (key) =>
        !Number.isFinite(copy.perturbation?.[key]) || copy.perturbation[key] < 0
    )
  ) {
    throw new RangeError('Invalid voice fitter state');
  }
  return {
    version: copy.version,
    histograms: fieldsOf(copy.histograms, Object.keys(HISTOGRAMS)),
    duration: copy.duration,
    voicedSeconds: copy.voicedSeconds,
    speechSeconds: copy.speechSeconds,
    nuclei: copy.nuclei,
    landmarks: copy.landmarks,
    voicedFrames: copy.voicedFrames,
    mel: copy.mel,
    tilt: copy.tilt,
    diagnostics: fieldsOf(copy.diagnostics, diagnosticFields),
    perturbation: fieldsOf(copy.perturbation, perturbationFields),
  };
}
export function addValue(state, key, value) {
  if (!Number.isFinite(value) || (key === 'f0' && value <= 0)) {
    return;
  }
  const [min, max, step] = HISTOGRAMS[key];
  const x = key === 'f0' ? 48 * Math.log2(value / 50) : value;
  const index = Math.round((Math.max(min, Math.min(max, x)) - min) / step);
  state.histograms[key][index]++;
}
function binValue(key, i) {
  const [a, , d] = HISTOGRAMS[key];
  return key === 'f0' ? 50 * 2 ** (i / 48) : a + i * d;
}
export function histogramCount(state, key) {
  return state.histograms[key].reduce((a, b) => a + b, 0);
}
export function quantile(state, key, p = 0.5) {
  const bins = state.histograms[key];
  const count = histogramCount(state, key);
  if (!count) {
    return 0;
  }
  const at = p * (count - 1);
  let sum = 0,
    lo = null;
  for (let i = 0; i < bins.length; i++) {
    sum += bins[i];
    if (lo === null && sum > Math.floor(at)) {
      lo = binValue(key, i);
    }
    if (sum > Math.ceil(at)) {
      return lo + (binValue(key, i) - lo) * (at - Math.floor(at));
    }
  }
  return binValue(key, bins.length - 1);
}
export function medianSd(state, key) {
  const centre = quantile(state, key),
    count = histogramCount(state, key);
  if (!count) {
    return 0;
  }
  const bins = state.histograms[key];
  const values = [];
  for (let i = 0; i < bins.length; i++) {
    if (bins[i] > 0) {
      values.push([Math.abs(binValue(key, i) - centre), bins[i]]);
    }
  }
  values.sort((a, b) => a[0] - b[0]);
  const at = (count - 1) / 2;
  const lower = Math.floor(at);
  const upper = Math.ceil(at);
  let sum = 0,
    lo = null,
    mad = 0;
  for (const [d, n] of values) {
    sum += n;
    if (lo === null && sum > lower) {
      lo = d;
    }
    if (sum > upper) {
      mad = lo + (d - lo) * (at - lower);
      break;
    }
  }
  // Half a bin is the quantisation floor, including a perfectly steady tone.
  const width =
    key === 'f0' ? centre * (2 ** (1 / 48) - 1) : HISTOGRAMS[key][2];
  return (1.4826 * Math.max(mad, width / 2)) / Math.sqrt(count / 20);
}
const FRAME_FORMANTS = ['f1', 'f2', 'f3', 'f4'];
const FRAME_SOURCE_FEATURES = ['rd', 'hnr', 'cpp', 'h1h2Source', 'h1h2'];

function collectFrames(state, frames, pitch, formants, source, formantCount) {
  const trackedFormants = Math.min(FRAME_FORMANTS.length, formantCount);
  for (let t = 0; t < frames.count; t++) {
    if (!(pitch.f0[t] > 0)) {
      continue;
    }
    state.voicedFrames++;
    state.voicedSeconds += frames.hop;
    addValue(state, 'f0', pitch.f0[t]);
    state.tilt += frames.tilt[t];
    for (let k = 0; k < 24; k++) {
      state.mel[k] += frames.mel[t * 24 + k];
    }
    const base = t * 4;
    for (let k = 0; k < trackedFormants; k++) {
      if (formants.valid[base + k]) {
        addValue(state, FRAME_FORMANTS[k], formants.frequency[base + k]);
      }
    }
    if (
      formantCount >= 3 &&
      !formants.nasal[t] &&
      formants.valid[base] &&
      formants.valid[base + 1] &&
      formants.valid[base + 2]
    ) {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        sum += formants.frequency[base + k] * (k + 0.5);
      }
      addValue(state, 'dF', sum / 8.75);
    }
    if (source?.reliable[t]) {
      for (const key of FRAME_SOURCE_FEATURES) {
        addValue(state, key, source[key][t]);
      }
    }
  }
}
function collectDiagnostics(state, legacy) {
  const weight = legacy.voicedDuration / 0.01;
  state.diagnostics.frames += weight;
  for (const key of ['hnr', 'h1h2']) {
    state.diagnostics[key] += legacy[key] * weight;
  }
}

function analyzeVoiceInput(samples, sampleRate, options, storage) {
  const { profile, kernels } = options;
  const frames = measure(profile, 'Front end', () =>
    analyzeOwnedFrames(
      samples,
      sampleRate,
      {
        order: options.order,
        rate: options.analysisRate,
        hop: options.analysisHop ?? 0.005,
      },
      storage
    )
  );
  const pitch = measure(profile, 'Pitch', () =>
    trackPitch(frames, { kernels })
  );
  return { frames, pitch };
}

function analyzeVoiceSource(
  frames,
  pitch,
  { estimateSource, profile, kernels, trace }
) {
  return estimateSource === false
    ? null
    : measure(profile, 'Inverse filter', () =>
        inverseFilter(frames, { pitch, kernels, trace: trace ?? null })
      );
}

export function accumulate(
  state,
  samples,
  sampleRate,
  options = {},
  diagnostics = true,
  captureDiagnostics = null
) {
  return withFrameStorage((storage) =>
    accumulateWithStorage(
      state,
      samples,
      sampleRate,
      options,
      { diagnostics, captureDiagnostics },
      storage
    )
  );
}

function accumulateWithStorage(
  state,
  samples,
  sampleRate,
  options,
  { diagnostics, captureDiagnostics },
  storage
) {
  const maxSeconds = options.maxDuration ?? 30;
  const input = Float32Array.from(
    samples.length > maxSeconds * sampleRate
      ? sliceVoiceSamples(samples, Math.floor(maxSeconds * sampleRate))
      : samples
  );
  const { profile } = options;
  const { frames, pitch } =
    options.frontEnd ?? analyzeVoiceInput(input, sampleRate, options, storage);
  // Use the tracker's initial tract prior for every stretch. Re-estimating
  // that prior from a whole utterance makes the pooled dF depend on splits.
  const formants = measure(profile, 'Formants', () =>
    trackBatchFormants(frames, { pitch, vocalTractLength: 16.5 })
  );
  const source = analyzeVoiceSource(frames, pitch, options);
  const analysis = prepareLegacyVoice(
    input,
    sampleRate,
    { ...options, diagnosticsOnly: true },
    true
  );
  const legacy = diagnostics ? analysis.complete() : analysis.rateFeatures;
  captureDiagnostics?.(analysis.complete);
  state.duration += input.length / sampleRate;
  // A 40 ms sliding window represents its 10 ms hop plus 30 ms at
  // the stretch edges. Include that coverage when pooling stretches.
  const speech =
    legacy.activeDuration > 0
      ? Math.min(input.length / sampleRate, legacy.activeDuration + 0.03)
      : 0;
  state.speechSeconds += speech;
  if (diagnostics) {
    collectDiagnostics(state, legacy);
  }
  countNuclei(state, input, sampleRate, frames, {
    order: options.order,
    rate: options.analysisRate,
    retainCarry: options.retainNucleiCarry,
    hop: options.analysisHop,
  });
  collectFrames(
    state,
    frames,
    pitch,
    formants,
    source,
    options.formantCount ?? Math.min(4, Math.floor((0.45 * frames.rate) / 1000))
  );
  if (pitch.perturbation) {
    for (const key of Object.keys(state.perturbation)) {
      state.perturbation[key] += pitch.perturbation[key];
    }
  }
  options.trace?.({
    stage: 'voice-fit-statistics',
    voicedFrames: state.voicedFrames,
    duration: state.duration,
  });
  return state;
}
export function stateFeatures(state) {
  const f0 = quantile(state, 'f0'),
    f0Low = quantile(state, 'f0', 0.05),
    f0High = quantile(state, 'f0', 0.95);
  const spacing = quantile(state, 'dF');
  return {
    duration: state.duration,
    activeDuration: state.speechSeconds,
    voicedDuration: state.voicedSeconds,
    f0,
    f0Low,
    f0High,
    f0Range: f0Low > 0 ? 12 * Math.log2(f0High / f0Low) : 0,
    formants: [1, 2, 3, 4].map((k) => quantile(state, `f${k}`)),
    formantSpacing: spacing,
    vocalTractLength: spacing > 0 ? 17500 / spacing : 0,
    h1h2: state.diagnostics.h1h2 / Math.max(1, state.diagnostics.frames),
    hnr: state.diagnostics.hnr / Math.max(1, state.diagnostics.frames),
    rd: quantile(state, 'rd'),
    cpp: quantile(state, 'cpp'),
    h1h2Source: quantile(state, 'h1h2Source'),
    syllableRate:
      state.speechSeconds > 0 ? totalNuclei(state) / state.speechSeconds : 0,
  };
}
// Relative sd of the speaking-time rate: calibration residuals reach 3 %,
// and a female head speaks the same plan up to 5 % faster
// (experiments/issue-63/speech-time-calibrate.txt, rate-counters.txt).
const SPEECH_TIME_SD = 0.04;
// The f0 range and median of a sentence depend on its words: with a
// transcript they are read against the plan of the same words, without one
// the range against the default head on MATCH_TEXT and the pitch from the
// recording's f0 distribution.
function pitchReading(state, features, f0Sd, head, options) {
  if (!options.transcript) {
    let pitch = features.f0;
    if (options.telephone && !options.medianPitch) {
      // Centre the 10th–90th percentile range in semitones to reduce the
      // influence of how long a phrase stays at high or low pitches.
      // Keep that centre within the central half of the observed pitches.
      const centre = Math.sqrt(
        quantile(state, 'f0', 0.1) * quantile(state, 'f0', 0.9)
      );
      pitch = Math.max(
        quantile(state, 'f0', 0.25),
        Math.min(quantile(state, 'f0', 0.75), centre)
      );
    }
    return { range: null, pitch, pitchSd: f0Sd };
  }
  const range = transcriptPitchRange(
    features.f0Range,
    options.transcript,
    options
  );
  const pitch = transcriptPitch(
    features.f0,
    options.transcript,
    range ?? head.pitchRange,
    options
  );
  return pitch === null
    ? { range, pitch: features.f0, pitchSd: f0Sd }
    : { range, pitch, pitchSd: (f0Sd * pitch) / features.f0 };
}
function pitchUncertainty(state) {
  // medianSd assumes 20 frames of 5 ms per independent observation.
  // Live sessions use 10 ms hops, and resumed states can contain both.
  // Every voiced frame contributes an f0, so use its total coverage here.
  // Keep the histogram primitive and the reported frame count unchanged.
  const ticks = Math.round(state.voicedSeconds / 0.005);
  return (
    medianSd(state, 'f0') * (ticks ? Math.sqrt(state.voicedFrames / ticks) : 1)
  );
}

export class NoVoicedSpeechError extends Error {
  constructor() {
    super('No voiced speech found in the recording');
  }
}

export function statisticsResult(state, options = {}) {
  if (state.voicedFrames < 20) {
    throw new NoVoicedSpeechError();
  }
  const features = stateFeatures(state),
    head = normalizeHeadConfig(options.initialHead);
  const parameters = Object.fromEntries(
    HEAD_PARAMETERS.map((p) => [
      p.key,
      {
        value: head[p.key],
        sd: 0,
        source: Number.isFinite(options.initialHead?.[p.key])
          ? 'initial'
          : 'default',
        frames: 0,
      },
    ])
  );
  const parts = options.parts ?? ['tract', 'pitch', 'source', 'rate'];
  const fit = (part, key, value, sd, frames) => {
    if (!parts.includes(part) || !frames || !Number.isFinite(value)) {
      return;
    }
    const p = HEAD_PARAMETERS.find((p) => p.key === key);
    head[key] = Math.max(p.min, Math.min(p.max, value));
    parameters[key] = {
      value: head[key],
      sd: Math.max(sd, Number.EPSILON),
      source: 'statistics',
      frames,
    };
  };
  const count = (key) => histogramCount(state, key),
    sd = (key) => medianSd(state, key);
  // Without a transcript the reading is divided by the text-averaged ratio
  // and its sd includes the spread across texts; with one, correctTract
  // (voice-fit.js) removes the bias of the words after rendering them.
  const text = options.transcript ? { ratio: 1, spread: 0 } : TEXT_TRACT,
    tract = features.vocalTractLength / text.ratio,
    tractSd = (17500 * sd('dF')) / features.formantSpacing ** 2 / text.ratio;
  fit(
    'tract',
    'vocalTractLength',
    tract,
    Math.sqrt(tractSd ** 2 + (text.spread * tract) ** 2),
    count('dF')
  );
  const f0Sd = pitchUncertainty(state);
  const { range, pitch, pitchSd } = pitchReading(
    state,
    features,
    f0Sd,
    head,
    options
  );
  fit('pitch', 'pitch', pitch, pitchSd, count('f0'));
  const rangeFactor =
    range === null
      ? PITCH_RANGE_FACTOR
      : range / Math.max(features.f0Range, 0.25);
  fit(
    'pitch',
    'pitchRange',
    range ?? features.f0Range * PITCH_RANGE_FACTOR,
    (((f0Sd / features.f0) * 12) / Math.LN2) * rangeFactor,
    count('f0')
  );
  const breathiness = cppBreathiness(quantile(state, 'cpp'), features.f0);
  fit(
    'source',
    'breathiness',
    breathiness.value,
    Math.min(1, sd('cpp') / Math.max(0.1, breathiness.slope)),
    count('cpp')
  );
  // The median rd is compressed and saturates at high pitch; it is read
  // against the default head at the measured pitch and breathiness.
  const tenseness = rdTenseness(
    features.rd,
    features.f0,
    count('cpp') ? breathiness.value : DEFAULT_HEAD.breathiness
  );
  fit(
    'source',
    'tenseness',
    tenseness.value,
    Math.min(
      1,
      Math.max(tenseness.spread, sd('rd') / Math.max(0.05, tenseness.slope))
    ),
    count('rd')
  );
  const p = state.perturbation;
  if (p.periods >= 20 && p.pairs > 0) {
    const jitter = (100 * p.periodDiff) / p.pairs / (p.period / p.periods);
    const shimmer =
      p.amplitude > 0
        ? (100 * p.amplitudeDiff) / p.pairs / (p.amplitude / p.periods)
        : 0;
    for (const [key, value] of [
      ['jitter', jitter],
      ['shimmer', shimmer],
    ]) {
      fit(
        'source',
        key,
        jitterToHead(value),
        Math.max(0.01, value / Math.sqrt(p.periods / 20)),
        p.periods
      );
    }
  }
  // With a transcript the recording says the planned syllables, so the
  // speaking time, steady within 3 % across texts and rates, replaces the
  // syllable count, which scatters by 10 to 35 % across heads
  // (experiments/issue-63/rate-counters.txt, speech-time-calibrate.txt).
  const timed = options.transcript
    ? transcriptSpeechRate(state.speechSeconds, options.transcript, options)
    : null;
  if (timed !== null) {
    fit(
      'rate',
      'speechRate',
      timed,
      timed * SPEECH_TIME_SD,
      Math.round(state.speechSeconds * 100)
    );
    return { head, parameters, features };
  }
  // A transcript the speaking time cannot read (no planned syllables) still
  // names the words; otherwise the syllable rate of an average text is used.
  const syllableRate =
    features.syllableRate / (options.transcript ? 1 : TEXT_SYLLABLE_RATIO);
  fit(
    'rate',
    'speechRate',
    syllableRate / DEFAULT_SYLLABLE_RATE,
    Math.max(
      0.01,
      syllableRate /
        DEFAULT_SYLLABLE_RATE /
        Math.sqrt(Math.max(1, totalNuclei(state)))
    ),
    totalNuclei(state)
  );
  return { head, parameters, features };
}
