/** Reproduce the timing, pitch and prosody of speech with simulated audio. Unlicense. */
import { DEFAULT_HEAD } from '../head-config.js';
import { compareRecordings } from '../metrics/compare.js';
import { alignEdits, tokenize } from '../metrics/text.js';
import {
  recognize,
  RecognitionError,
  recognitionLanguages,
  validateRate,
  validateSamples,
} from '../recognition/recognizer.js';
import { loadVoice, saveVoice } from '../voice-file.js';
import { applyPitch, matchLoudness } from './copy-prosody.js';
import { refineCopy, selectRefinement } from './copy-refinement.js';
import { applyPaths, fitPaths } from './copy-paths.js';
import {
  applySpectrum,
  fitSpectrum,
  reduceBackground,
} from './copy-spectrum.js';
import { recoverCopySimulation } from './copy-simulation.js';
import {
  planRecording,
  renderScore,
  scoreRenderSettings,
  toScore,
} from './score.js';
import { chooseSource, selectTimedSource } from './copy-source.js';
import { useTranscript } from './copy-transcript.js';
import { copyVoice } from './voice-session.js';
import { warpPlan } from './warp.js';

const DEFAULT_IMPOSE = {
  durations: true,
  pitch: true,
  voicing: true,
  loudness: true,
  modes: true,
};

const syllables = (result) => result.words.flatMap((word) => word.syllables);
const readings = (syllables) =>
  syllables.map(({ ipa }) => tokenize(ipa, 'phone').join(' '));

function timingError(score, copy) {
  const before = syllables(score);
  const after = syllables(copy);
  const { pairs } = alignEdits(readings(before), readings(after));
  return pairs.length
    ? (1000 *
        pairs.reduce(
          (sum, [i, j]) => sum + Math.abs(before[i].start - after[j].start),
          0
        )) /
        pairs.length
    : null;
}

export function measureCopyMetrics(
  samples,
  sampleRate,
  output,
  score,
  options,
  { warnings, plan, measured }
) {
  let timing = null;
  const diagnostics = [...warnings];
  try {
    const replay =
      plan &&
      recoverCopySimulation(
        output.samples,
        output.sampleRate,
        [score.language],
        loadVoice(score.voice).head
      );
    const copy =
      replay?.recognition ??
      recognizeWithVoice(
        output.samples,
        output.sampleRate,
        score.voice,
        options,
        false
      );
    timing = timingError(score, copy);
  } catch (error) {
    if (!(error instanceof RecognitionError)) {
      throw error;
    }
    diagnostics.push({
      message: `Copy timing could not be measured: ${error.message}`,
    });
  }
  return {
    ...(measured ?? compareRecordings({ samples, sampleRate }, output)),
    timingError: timing,
    warnings: diagnostics,
  };
}

/** The recogniser takes the name of an Engine from createEngine(). */
function engineName(engine) {
  return typeof engine === 'string' || engine === undefined
    ? engine
    : engine?.name;
}

function recognizeWithVoice(
  samples,
  sampleRate,
  voice,
  options,
  includeModeLabels = true
) {
  const { head, articulationOffsets } = loadVoice(voice);
  return recognize(samples, sampleRate, {
    engine: engineName(options.engine),
    languages: options.languages,
    voice: head,
    articulationOffsets,
    deterministic: true,
    includeModeLabels,
    segments: includeModeLabels,
    profile: options.profile,
  });
}

function analyze(samples, sampleRate, options, impose) {
  if (options.transcript !== undefined) {
    recognitionLanguages(options.languages);
    return useTranscript(samples, sampleRate, options);
  }
  if (options.voice) {
    const voice = saveVoice(loadVoice(options.voice));
    return {
      voice,
      recognition: recognizeWithVoice(samples, sampleRate, voice, options),
      warnings: [],
    };
  }
  const languages = recognitionLanguages(options.languages);
  if (
    !options.refine &&
    Object.keys(DEFAULT_IMPOSE).every((key) => impose[key])
  ) {
    const verified = recoverCopySimulation(samples, sampleRate, languages);
    if (verified) {
      return verified;
    }
  }
  const copied = copyVoice(samples, sampleRate, {
    profile: options.profile,
    languages,
    engine: options.engine,
  });
  options.profile?.('Fit and transcribe');
  let alternative;
  const voice =
    copied.voice && impose.durations && impose.pitch && impose.modes
      ? chooseSource(copied, samples, sampleRate, options.seed ?? 1, {
          trace: options.trace,
          onAlternative: (v) => {
            alternative = v;
          },
          impose,
        })
      : copied.voice;
  return {
    alternative,
    voice: voice ?? saveVoice(DEFAULT_HEAD),
    recognition: voice ? { ...copied.recognition, voice } : copied.recognition,
    warnings: copied.voice
      ? []
      : [{ message: 'No voice fit was available; using the default voice.' }],
  };
}

export function copyRecording(samples, sampleRate, options = {}) {
  validateRate(sampleRate);
  if (!samples?.length) {
    throw new RangeError('copyRecording needs a nonempty recording');
  }
  validateSamples(samples);
  if (options.noisePrefixMs !== undefined) {
    samples = reduceBackground(samples, sampleRate, options.noisePrefixMs);
    options.trace?.({
      stage: 'copy-background',
      prefixMs: options.noisePrefixMs,
    });
  }
  const { refineBudget = 200 } = options;
  if (!Number.isSafeInteger(refineBudget) || refineBudget < 0) {
    throw new RangeError('refineBudget must be a nonnegative integer');
  }
  const impose = { ...DEFAULT_IMPOSE, ...options.impose };
  const analyzed = analyze(samples, sampleRate, options, impose);
  options.profile?.('Analyze');
  const first = replayCopy(analyzed, samples, sampleRate, options, impose);
  // Recheck the fitted noise level on the output solver. The full 3D
  // solvers and the separate articulation search already require costly
  // renders, so keep this second pass to unrefined waveguide copies.
  if (
    !analyzed.alternative ||
    (options.refine && refineBudget) ||
    scoreRenderSettings(first.score.render, options).solver !== 'waveguide'
  ) {
    return first;
  }
  const voice = analyzed.alternative;
  const other = replayCopy(
    {
      ...analyzed,
      voice,
      recognition: { ...analyzed.recognition, voice },
    },
    samples,
    sampleRate,
    options,
    impose
  );
  return selectTimedSource(first, other, options.trace);
}

function replayCopy(analyzed, samples, sampleRate, options, impose) {
  const { seed = 1, refine = false, refineBudget = 200 } = options;
  const warnings = [...analyzed.warnings];
  let score = makeScore(
    { ...analyzed, warnings },
    samples,
    sampleRate,
    options,
    impose,
    seed
  );
  let output;
  let measured;
  if (refine && refineBudget) {
    const refined = refineCopy(score, samples, sampleRate, {
      seed,
      budget: refineBudget,
    });
    const best = selectRefinement(score, refined, (trial) => {
      const audio = renderScore(trial, options);
      const metrics = compareRecordings({ samples, sampleRate }, audio);
      return { score: trial, output: audio, metrics };
    });
    score = best.score;
    output = best.output;
    measured = best.metrics;
  } else {
    output = renderScore(score, options);
  }
  if (options.matchPaths && !analyzed.plan) {
    const paths = fitPaths({ samples, sampleRate }, output);
    score.paths = paths;
    output.samples = applyPaths(output.samples, output.sampleRate, paths);
    measured = undefined;
    options.trace?.({
      stage: 'copy-paths',
      rate: paths.spectrum.rate,
      knots: paths.gains.length,
      taps: paths.gains[0].length,
    });
  } else if (options.matchSpectrum && !analyzed.plan) {
    const spectrum = fitSpectrum({ samples, sampleRate }, output);
    score.spectrum = spectrum;
    output.samples = applySpectrum(output.samples, output.sampleRate, spectrum);
    measured = undefined;
    options.trace?.({
      stage: 'copy-spectrum',
      rate: spectrum.rate,
      frames: spectrum.gains.length,
      bands: spectrum.gains[0].length,
    });
  }
  options.profile?.('Replay');
  const { voice, recognition } = analyzed;
  const metrics = measureCopyMetrics(
    samples,
    sampleRate,
    output,
    score,
    options,
    { ...analyzed, warnings, measured }
  );
  return { ...output, score, voice, recognition, metrics };
}

function makeScore(
  { voice, recognition, warnings, plan, transcriptPlan },
  samples,
  sampleRate,
  options,
  impose,
  seed
) {
  const modes = impose.modes ? recognition.modes : [];
  const duration = samples.length / sampleRate;
  const render = {
    tier: options.tier,
    seed,
    sampleRate: options.sampleRate,
    openingDetail: options.openingDetail,
  };
  let voicing;
  if (!plan) {
    const settings = scoreRenderSettings(render, options);
    plan =
      transcriptPlan ??
      planRecording(
        recognition.ipa,
        recognition.languages[0]?.language,
        voice,
        modes
      );
    if (impose.durations && !transcriptPlan) {
      plan = warpPlan(plan, recognition.segments ?? [], { duration });
      warnings.push(...plan.warnings);
    }
    if (impose.pitch) {
      voicing = applyPitch(plan, samples, sampleRate, modes, impose.voicing);
    }
    if (impose.loudness) {
      matchLoudness(plan, samples, sampleRate, seed, settings);
    }
  }
  const score = toScore(plan, { ...recognition, modes }, voice);
  if (voicing) {
    score.voicing = voicing;
  }
  score.planDuration = plan.duration;
  score.duration = duration;
  score.render = render;
  return score;
}
