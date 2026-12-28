/** Pass generators operating on an immutable audio snapshot. Unlicense. */
import { createVoiceFitter, fitVoiceSteps } from '../analysis/voice-fit.js';
import {
  NoVoicedSpeechError,
  statisticsResult,
} from '../analysis/voice-fit-statistics.js';
import { lexiconRevision } from '../g2p/lexicon.js';
import {
  decodeRecognitionAudio,
  recognitionSettings,
  recognizeDecoded,
  usesWordDecoder,
} from '../recognition/recognizer.js';
import {
  measuredRate,
  phoneObservations,
  refineFromPhones,
  scoreVoice,
  uncertaintyFor,
  usableReading,
} from './refine.js';
import { parameterChanges } from './numerics.js';

function fitOptions(samples, settings) {
  return {
    language: settings.language,
    engine: settings.engine ?? 'js',
    preset: settings.preset,
    maxDuration: samples.length / settings.sampleRate,
    profile: settings.profile,
  };
}

const snapshotDecodes = new WeakMap();

function decodeWindow(samples, settings, options, level) {
  const { sampleRate } = settings;
  // Refinement also needs the word decoder's complete acoustic frames.
  // Own them for this snapshot. Borrowed scratch columns may be overwritten
  // by any later analysis, including a trial rendering in the same pass.
  const decode = () =>
    decodeRecognitionAudio(samples, sampleRate, options, level, undefined, {
      includeModeFrames: true,
    });
  // The built-in word decoder is independent of the fitted voice. Keep its
  // result for the lifetime of the immutable window, while still measuring
  // each candidate's word prosody. Custom stages and profiling observe every
  // decode.
  if (
    !usesWordDecoder(options) ||
    settings.stages !== undefined ||
    options.profile ||
    Array.isArray(options.whisper)
  ) {
    return decode();
  }
  const key = [
    sampleRate,
    level,
    options.modes,
    options.whisper,
    options.oov,
    lexiconRevision(),
    ...options.languages,
  ];
  const last = snapshotDecodes.get(samples);
  if (
    last?.settings === settings &&
    last.key.length === key.length &&
    last.key.every((value, i) => value === key[i])
  ) {
    return last.result;
  }
  const result = decode();
  snapshotDecodes.set(samples, { key, settings, result });
  return result;
}

function read(samples, voice, settings) {
  const options = recognitionSettings({
    ...settings,
    engine: settings.recognitionEngine,
    // Fitting consumes the decoded phones and word timing/stress. The
    // streaming recognizer supplies mode labels to session listeners.
    includeModeLabels: false,
    voice: voice.head,
    articulationOffsets: voice.articulationOffsets,
  });
  const level = settings.level === 'auto' ? 'medium' : settings.level;
  const { decoded, input, rate } = decodeWindow(
    samples,
    settings,
    options,
    level
  );
  return { decoded, input, rate, options, level };
}

function withWords({ decoded, input, rate, options, level }) {
  return {
    decoded,
    words: recognizeDecoded(decoded, input, rate, options, level, false).words,
  };
}

const snapshotStatistics = new WeakMap();

function fittedSnapshots(settings) {
  let snapshots = snapshotStatistics.get(settings);
  if (!snapshots) {
    snapshots = new WeakMap();
    snapshotStatistics.set(settings, snapshots);
  }
  return snapshots;
}

function* statistics(samples, settings) {
  // Refinement can run several times on the same immutable window. Its
  // acoustic statistics depend on the samples and settings, not the voice.
  const snapshots = fittedSnapshots(settings);
  if (snapshots.has(samples)) {
    return snapshots.get(samples);
  }
  try {
    const { state } = yield* fitVoiceSteps(samples, settings.sampleRate, {
      ...fitOptions(samples, settings),
      refine: false,
    });
    snapshots.set(samples, state);
    return state;
  } catch (error) {
    if (!(error instanceof NoVoicedSpeechError)) {
      throw error;
    }
    snapshots.set(samples, null);
    return null;
  }
}

function searchHead(fit, samples, settings) {
  return createVoiceFitter({ state: fit }).result({
    ...fitOptions(samples, settings),
    samples,
    sampleRate: settings.sampleRate,
    refine: true,
    maxRenders: 24,
  });
}

export const sessionPasses = {
  *fitting(samples, context, settings) {
    let fit;
    try {
      // Start from measured statistics and score the initial head with one render.
      fit = yield* fitVoiceSteps(samples, settings.sampleRate, {
        ...fitOptions(samples, settings),
        maxRenders: 1,
      });
    } catch (error) {
      return { failed: true, error };
    }
    fittedSnapshots(settings).set(samples, fit.state);
    return {
      voice: { head: fit.head, preset: fit.preset },
      distance: fit.distance,
    };
  },

  *inverting(samples, { voice, distance, searchRecording }, settings) {
    yield;
    let decoded = read(samples, voice, settings);
    yield;
    if (!Number.isFinite(distance)) {
      const fit = yield* statistics(samples, settings);
      if (fit) {
        yield;
        distance = scoreVoice(voice, fit, samples, settings);
      }
    }
    // A completed recording cannot supply another second of speech.
    // Even with too few reliable phones, its global acoustics can
    // improve the head. Keep the same evidence floor for convergence.
    if (searchRecording && !usableReading(decoded.decoded)) {
      const fit = yield* statistics(samples, settings);
      if (fit) {
        const result = searchHead(fit, samples, settings);
        if (result.distance < distance) {
          distance = result.distance;
          voice = { ...voice, head: result.head, preset: result.preset };
          decoded = read(samples, voice, settings);
        }
      }
    }
    const usable = Number.isFinite(distance) && usableReading(decoded.decoded);
    const reading = usable
      ? withWords(decoded)
      : { decoded: decoded.decoded, words: [] };
    return { voice, distance, reading, usable };
  },

  *refining(samples, context, settings) {
    const { voice, reading, distance, stableCount } = context;
    let currentReading = reading;
    if (!currentReading) {
      yield;
      currentReading = withWords(read(samples, voice, settings));
    }
    const tokens = yield* phoneObservations(currentReading, voice, settings);
    const fit = tokens.length ? yield* statistics(samples, settings) : null;
    if (!fit) {
      return { wait: true };
    }
    yield;
    const objective = (voiceToScore) => {
      const value = scoreVoice(voiceToScore, fit, samples, settings);
      settings.profile?.(
        `Speaker proposal at rate ${voiceToScore.head.speechRate}, distance ${value}`
      );
      return value;
    };
    const limit = Math.min(distance, objective(voice));
    let proposal = yield* refineFromPhones(voice, tokens, objective, limit);
    // A short recording may have very few correctly aligned vowels. Try
    // an independent fit of the whole take once. Compare both candidates
    // on the same samples, with the same render-back distance.
    if (context.searchRecording) {
      const result = searchHead(fit, samples, settings);
      if (result.distance < proposal.distance) {
        proposal = {
          candidate: { ...voice, head: result.head, preset: result.preset },
          distance: result.distance,
        };
      }
    }
    const { candidate } = proposal;
    const error = candidate === voice ? distance : proposal.distance;
    yield;
    const next = withWords(read(samples, candidate, settings));
    const changes = parameterChanges(voice.head, candidate.head);
    const unchanged =
      usableReading(next.decoded) &&
      Object.values(changes).every((change) => change < settings.tolerance) &&
      next.decoded.ipa === currentReading.decoded.ipa;
    const stable = (unchanged ? stableCount + 1 : 0) >= settings.stablePasses;
    const folds = stable ? [] : null;
    const uncertainty = stable
      ? yield* uncertaintyFor(candidate, tokens, folds)
      : null;
    return {
      voice: candidate,
      distance: error,
      reading: next,
      changes,
      unchanged,
      stable,
      folds,
      tokenCount: tokens.length,
      measuredRate: stable ? measuredRate(voice, tokens) : undefined,
      uncertainty,
    };
  },

  *tracking(samples, { voice }, settings) {
    yield;
    const decoded = read(samples, voice, settings);
    yield;
    const tokens = yield* phoneObservations(
      withWords(decoded),
      voice,
      settings
    );
    const fit = yield* statistics(samples, settings);
    if (!fit) {
      return null;
    }
    yield;
    const distance = scoreVoice(voice, fit, samples, settings);
    const estimate =
      fit.voicedSeconds >= 3
        ? statisticsResult(fit, { parts: ['tract'] }).parameters
            .vocalTractLength
        : null;
    const tractLength = estimate?.frames ? estimate.value : undefined;
    return { tokens, distance, samples, fit, tractLength };
  },

  *updating(samples, context, settings) {
    const { voice, candidate: seed, tokens, fit, distance } = context;
    const objective = (candidateVoice) => {
      const value = scoreVoice(candidateVoice, fit, samples, settings);
      settings.profile?.(
        `Speaker update from ${voice.head.speechRate} to ${candidateVoice.head.speechRate}, distance ${distance} to ${value}`
      );
      return value;
    };
    const { candidate, distance: error } = yield* refineFromPhones(
      voice,
      tokens,
      objective,
      distance,
      seed
    );
    const uncertainty =
      candidate === voice
        ? null
        : (context.uncertainty ?? (yield* uncertaintyFor(candidate, tokens)));
    return { voice: candidate, distance: error, uncertainty };
  },
};
