/** Public audio recognition and shared batch/stream composition. Unlicense. */
import { resample } from '../audio/resample.js';
import { samplesAreFinite } from '../audio/sample-validation.js';
import { AUTO_LANGUAGES, RECOGNITION_LANGUAGES } from './languages.js';
import { registeredLexicons } from '../g2p/lexicon.js';
import { decoderWhisperSpans } from './decode-pipeline.js';
import { audioToIpa, audioToIpaParallel } from './decode.js';
import {
  HMM_LOW_BATCH_SEARCH,
  HMM_LOW_MULTILINGUAL_SEARCH,
} from './hmm-decode.js';
import { hmmAudioToIpa } from './hmm-stage.js';
import { withFrameStorage } from './frame-storage.js';
import { createRecognitionEngine, getRecognitionEngine } from './engine.js';
import { ipaToText } from './ipa-to-text.js';
import { recognitionInput } from './input.js';
import { identifyLanguage, languageShares } from './language-id.js';
import { measure } from './profile.js';
import { heardIpa, resultFromPath } from './result.js';
import { recognizeModes } from './modes.js';
import { markProsody, measureProsody } from './prosody.js';
import {
  applyRescoring,
  planRescoring,
  rescoreHypotheses,
  scoreJob,
} from './rescoring.js';
import { RESCORING_WEIGHT } from './rescoring-weights.js';
import { createRecognitionPool } from './pool.js';
import { aggregate, translated } from './recognizer-result.js';
import { pauseCuts } from './recognizer-pauses.js';
import { realiseChineseTones } from './zh-tones.js';

import { recognizeWordPhrases, usesWordPhrases } from './recognizer-stream.js';

export { createRecognizer } from './recognizer-stream.js';

export const RECOGNITION_LEVELS = Object.freeze({
  low: Object.freeze({ rate: 8000, hop: 0.01, beam: 8 }),
  medium: Object.freeze({ rate: 16000, hop: 0.005, beam: 32 }),
  high: Object.freeze({ rate: 16000, hop: 0.005, beam: 128 }),
});

// Short commands can afford a wider search and have less context.
const WIDE_SEARCH_SECONDS = 4;

export function levelForTier(name) {
  if (name === 'telephone' || name === 'narrowband') {
    return 'low';
  }
  return ['wideband', 'minimal', 'low'].includes(name) ? 'medium' : 'high';
}

export class RecognitionError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = 'RecognitionError';
    this.code = code;
  }
}

export function recognitionLanguages(languages = AUTO_LANGUAGES) {
  if (
    !Array.isArray(languages) ||
    !languages.length ||
    new Set(languages).size !== languages.length ||
    languages.some((language) => !RECOGNITION_LANGUAGES.includes(language))
  ) {
    throw new RangeError('languages must contain distinct supported codes');
  }
  return [...languages];
}

function checkOptions(nbest, level) {
  if (!Number.isInteger(nbest) || nbest < 1 || nbest > 10) {
    throw new RangeError('nbest must be an integer from 1 to 10');
  }
  if (level !== 'auto' && !Object.hasOwn(RECOGNITION_LEVELS, level)) {
    throw new RangeError('level must be auto, low, medium or high');
  }
}

function checkMinVoiced(minVoiced) {
  if (
    minVoiced !== undefined &&
    (!Number.isFinite(minVoiced) || minVoiced < 0)
  ) {
    throw new RangeError('minVoiced must be a non-negative number of seconds');
  }
  return minVoiced;
}

function checkDecoder(decoder = 'words') {
  if (decoder !== 'words' && decoder !== 'phones') {
    throw new RangeError('decoder must be words or phones');
  }
  return decoder;
}

export function recognitionSettings(options) {
  const {
    languages,
    voice = null,
    nbest = 1,
    segments = false,
    rescoring = false,
    modes = true,
    includeModeLabels = modes,
    whisper = 'auto',
    level = 'auto',
    stages = {},
    profile,
    deterministic = false,
    articulationOffsets,
  } = options;
  const supportedLanguages = recognitionLanguages(languages);
  checkOptions(nbest, level);
  const decoder = checkDecoder(options.decoder);
  if (rescoring && typeof rescoreHypotheses !== 'function') {
    throw new RecognitionError(
      'rescoring-unavailable',
      'IPA rescoring is unavailable'
    );
  }
  return {
    languages: supportedLanguages,
    voice,
    nbest,
    segments,
    rescoring,
    modes,
    includeModeLabels,
    whisper: decoderWhisperSpans(whisper),
    level,
    stages,
    profile,
    kernels: options.kernels ?? getRecognitionEngine(options),
    deterministic,
    articulationOffsets,
    decoder,
    oov: options.oov !== false,
    // Seconds of voiced (pitched) audio an input or phrase needs before it
    // can produce words; undefined takes the caller's default (issue 170).
    minVoiced: checkMinVoiced(options.minVoiced),
    // Opt-in diagnostics for language verification and speech modes.
    trace: options.trace,
  };
}

/**
 * The word decoder (Gaussian HMM over the lexicon) reads whole phrases;
 * rescoring needs the phone decoder's lattice.
 */
export function usesWordDecoder(settings) {
  return (
    settings.decoder === 'words' &&
    !settings.rescoring &&
    !settings.stages.audioToIpa
  );
}

export function validateRate(sampleRate) {
  if (
    !Number.isFinite(sampleRate) ||
    sampleRate < 8000 ||
    sampleRate > 192000
  ) {
    throw new RangeError('sampleRate must be from 8000 to 192000 Hz');
  }
}

export function validateSamples(samples) {
  if (!samplesAreFinite(samples)) {
    throw new RangeError('Audio samples must be finite');
  }
}

export function decoderOptions(settings, level, start = 0) {
  const { languages, voice, nbest, rescoring, whisper } = settings;
  return {
    ...RECOGNITION_LEVELS[level],
    languages,
    profile: settings.profile,
    kernels: settings.kernels,
    language: languages.length === 1 ? languages[0] : undefined,
    voice,
    articulationOffsets: settings.articulationOffsets,
    nbest: rescoring ? 10 : nbest,
    whisper:
      start && Array.isArray(whisper)
        ? whisper
            .filter(({ end }) => end > start)
            .map((span) => ({
              ...span,
              start: Math.max(0, span.start - start),
              end: span.end - start,
            }))
        : whisper,
  };
}

function decodeInput(samples, sampleRate, settings, level, start) {
  const options = decoderOptions(settings, level, start);
  const rate = Math.min(sampleRate, options.rate);
  const input =
    rate < sampleRate ? resample(samples, sampleRate, rate) : samples;
  return { input, rate, options };
}

export function decodeRecognitionAudio(
  samples,
  sampleRate,
  settings,
  level,
  start,
  wordOptions
) {
  const { input, rate, options } = decodeInput(
    samples,
    sampleRate,
    settings,
    level,
    start
  );
  if (usesWordDecoder(settings)) {
    const decoded = measure(settings.profile, 'Audio to IPA', () =>
      hmmAudioToIpa(input, rate, {
        languages: settings.languages,
        sourceRate: sampleRate,
        trace: settings.trace,
        whisper: options.whisper,
        oov: settings.oov,
        profile: settings.profile,
        kernels: settings.kernels,
        search: settings.search,
        maxWords: settings.maxWords,
        includeModeFrames: settings.includeModeLabels,
        includeWords: Boolean(
          wordOptions?.useModelWords ||
          wordOptions?.frontEnd ||
          settings.hmmWordSpans
        ),
        includeSyllables: Boolean(wordOptions?.frontEnd),
        ...wordOptions,
      })
    );
    return { decoded, input, rate };
  }
  const decoded = settings.stages.audioToIpa
    ? settings.stages.audioToIpa(input, rate, options)
    : audioToIpa(input, rate, {
        ...options,
        sourceRate: sampleRate,
        lattice: settings.rescoring,
      });
  return { decoded, input, rate };
}

export function emptyRecognition(nbest, segments = false) {
  const result = {
    ipa: '',
    text: '',
    languages: [],
    words: [],
    modes: [],
    voice: null,
  };
  if (nbest > 1) {
    result.alternatives = [];
  }
  if (segments) {
    result.segments = [];
  }
  return result;
}

/**
 * Seconds of speech evidence in a decoded input: frames with a pitch, plus
 * spans the caller marked as whispered. Noise rarely has a stable pitch,
 * while every spoken phrase but a whisper has some (issue 170).
 */
export function voicedSeconds(decoded, whisper) {
  const pitch = decoded.tracks?.pitch;
  let frames = 0;
  if (pitch?.f0) {
    const count = Math.min(pitch.count ?? pitch.f0.length, pitch.f0.length);
    for (let i = 0; i < count; i++) {
      frames += pitch.f0[i] > 0 ? 1 : 0;
    }
  }
  const marked = Array.isArray(whisper)
    ? whisper.reduce((sum, { start, end }) => sum + Math.max(0, end - start), 0)
    : 0;
  return frames * (pitch?.hop ?? 0) + marked;
}

/** Whether a decoded input passes the minVoiced speech gate. */
export function heardSpeech(decoded, minVoiced, whisper) {
  return !(minVoiced > 0) || voicedSeconds(decoded, whisper) >= minVoiced;
}

function timedPhones(decoded) {
  return decoded.segments?.length
    ? decoded.segments.flatMap((segment) => {
        if (segment.kind !== 'pause') {
          return [segment];
        }
        return segment.end - segment.start >= 0.3
          ? [{ ...segment, ipa: '|' }]
          : [];
      })
    : decoded.ipa;
}

function decodeText(input, settings, level, modelLanguage) {
  const { languages, stages, nbest } = settings;
  const language = languages.length === 1 ? languages[0] : undefined;
  // A verified synthesis model provides its own language. Injected stages
  // continue to receive the languages explicitly requested by the caller.
  const candidates =
    modelLanguage && !stages.identifyLanguage ? [modelLanguage] : languages;
  const identification = language
    ? null
    : measure(settings.profile, 'Language identification', () =>
        (stages.identifyLanguage ?? identifyLanguage)(input, {
          languages: candidates,
          kernels: settings.kernels,
        })
      );
  return measure(settings.profile, 'IPA to text', () =>
    (stages.ipaToText ?? ipaToText)(input, {
      language,
      spans: identification?.spans,
      boundaries:
        modelLanguage &&
        Array.isArray(input) &&
        input[0]?.modelWord !== undefined
          ? 'given'
          : undefined,
      nbest,
      kernels: settings.kernels,
      profile: settings.profile,
      beam: RECOGNITION_LEVELS[level].beam,
    })
  );
}

/** The word HMM already scored spellings against its language model. */
function modelText(sounds, modelWords) {
  const groups = new Map();
  for (const sound of sounds) {
    if (sound.kind !== 'pause') {
      const id = sound.modelWord;
      if (!groups.has(id)) {
        groups.set(id, []);
      }
      groups.get(id).push(sound);
    }
  }
  const path = [];
  const tokens = [];
  for (const [id, group] of groups) {
    const heard = recognitionInput(group, 'given').tokens;
    if (!heard.length) {
      continue;
    }
    const { text, language, unknown } = modelWords[id];
    path.push({
      from: tokens.length,
      to: tokens.length + heard.length,
      word: text,
      ipa: heardIpa(heard),
      language,
      cost: 0,
      unknown,
    });
    tokens.push(...heard);
  }
  return resultFromPath(path, tokens, modelWords[0]?.language);
}

function liveWordResult(decoded, sounds) {
  const tokens = [];
  const path = [];
  let index = -1;
  for (const sound of sounds) {
    if (sound.kind === 'pause') {
      continue;
    }
    if (sound.modelWord !== index) {
      index = sound.modelWord;
      const { text, language, unknown } = decoded.words[index];
      path.push({
        word: text,
        language,
        unknown,
        from: tokens.length,
        to: tokens.length,
        ipa: '',
        cost: 0,
      });
    }
    const word = path.at(-1);
    word.ipa += sound.ipa;
    word.to++;
    tokens.push(sound);
  }
  return resultFromPath(path, tokens, decoded.modelLanguage);
}

function recognizeProsody(decoded, samples, rate, settings, level) {
  const input = timedPhones(decoded);
  const pitch = decoded.tracks?.pitch;
  const spell = (sounds) =>
    decoded.useModelWords && settings.nbest === 1 && Array.isArray(sounds)
      ? modelText(sounds, decoded.words)
      : decodeText(sounds, settings, level, decoded.modelLanguage);
  if (!settings.modes || !pitch || !Array.isArray(input)) {
    return spell(input);
  }
  const options = {
    language:
      settings.languages.length === 1 ? settings.languages[0] : undefined,
    voice: settings.voice ?? decoded.voice,
    pitch,
    get frames() {
      return decoded.frames?.speech ? decoded.frames : undefined;
    },
    whisperSpans: settings.whisper === false ? [] : decoded.whisperSpans,
  };
  const measured = measure(settings.profile, 'Prosody', () =>
    measureProsody(samples, rate, input, options)
  );
  // The live HMM has already searched the lexicon and aligned its words.
  const primary = settings.liveWords
    ? liveWordResult(decoded, measured.sounds)
    : spell(measured.sounds);
  return markProsody(primary, measured, options);
}

function publicWord({
  text,
  ipa,
  language,
  start,
  end,
  confidence,
  syllables,
}) {
  return {
    text,
    ipa,
    language,
    start,
    end,
    confidence,
    syllables: syllables.map(({ text, ipa, start, end, stress }) => ({
      text,
      ipa,
      start,
      end,
      stress,
    })),
  };
}

function alternativesFor(decoded, primary, settings, level) {
  const candidates = [...(primary.alternatives ?? [])];
  if (candidates.length < settings.nbest - 1) {
    for (const reading of (decoded.nbest ?? []).slice(1)) {
      const { text, ipa } = decodeText(
        timedPhones(reading),
        { ...settings, nbest: 1 },
        level
      );
      candidates.push({ text, ipa, confidence: reading.confidence });
    }
  }
  candidates.sort((a, b) => b.confidence - a.confidence);
  const seen = new Set([primary.text]);
  return candidates
    .filter(({ text }) => {
      if (seen.has(text)) {
        return false;
      }
      seen.add(text);
      return true;
    })
    .slice(0, settings.nbest - 1);
}

export function recognizeDecoded(
  decoded,
  samples,
  rate,
  settings,
  level,
  final
) {
  if (!decoded.ipa) {
    return emptyRecognition(settings.nbest, settings.segments);
  }
  if (settings.rescoring && (final === 'batch' || final === 'stream')) {
    decoded = rescoreHypotheses(decoded, {
      preserveTiming: final === 'stream',
    });
  }
  const primary = recognizeProsody(decoded, samples, rate, settings, level);
  const withModes =
    settings.includeModeLabels && typeof recognizeModes === 'function'
      ? measure(settings.profile, 'Modes', () =>
          recognizeModes(
            samples,
            rate,
            {
              ...primary,
              ...(settings.liveWords &&
                !settings.voice && { phones: decoded.segments }),
              whisperSpans:
                settings.whisper === false ? [] : decoded.whisperSpans,
            },
            {
              voice: settings.voice ? { head: settings.voice } : undefined,
              trace: settings.trace,
              maxSeconds: samples.length / rate,
              profile: settings.profile,
              kernels: settings.kernels,
              frames: decoded.frames?.speech ? decoded.frames : undefined,
              wordFrames: decoded.modeFrames,
              pitch: settings.liveWords ? decoded.tracks.pitch : undefined,
              sourceStep:
                settings.liveWords && !settings.voice ? 0.02 : undefined,
              reuseFormantCandidates:
                settings.liveWords || final === 'batch' || final === 'parallel',
            }
          )
        )
      : primary;
  const toned = realiseChineseTones(withModes);
  const { ipa, text, modes = [] } = toned;
  const words = toned.words.map(publicWord);
  const result = {
    ipa,
    text,
    languages: languageShares(words),
    words,
    modes,
    voice: null,
  };
  if (settings.nbest > 1) {
    result.alternatives = alternativesFor(decoded, primary, settings, level);
  }
  if (settings.segments) {
    result.segments = (decoded.segments ?? [])
      .filter((segment) => segment.kind !== 'pause')
      .map(({ ipa, start, end, confidence }) => ({
        ipa,
        start,
        end,
        confidence,
      }));
  }
  return result;
}

/** Uniform audible energy lacks the 5 dB of contrast required by recognition. */
export function noisyFrames(energy, count, seconds) {
  if (!energy || count === 0 || seconds <= 1) {
    return false;
  }
  const sorted = energy.slice(0, count);
  if (Array.isArray(sorted)) {
    sorted.sort((a, b) => a - b);
  } else {
    sorted.sort();
  }
  const size = Math.max(1, Math.floor(count / 5));
  let loud = 0;
  let quiet = 0;
  for (let i = 0; i < size; i++) {
    loud += sorted[count - 1 - i];
    quiet += sorted[i];
  }
  // The analyzer uses -100 dB for exact silence.
  return loud / size > -99 && (loud - quiet) / size < 5;
}

function checkAudio(samples, sampleRate) {
  validateRate(sampleRate);
  validateSamples(samples);
  if (samples.length / sampleRate < 0.05) {
    throw new RecognitionError(
      'empty',
      'Recognition needs at least 50 ms of audio'
    );
  }
}

// Distinguish the built-in energy check from errors raised by a caller's
// profiling callback, even if it also throws a RecognitionError.
class LowContrastError extends RecognitionError {}

function checkNoise(decoded, duration) {
  if (noisyFrames(decoded.frames?.energy, decoded.frames?.count, duration)) {
    throw new LowContrastError(
      'too-noisy',
      'Audio has less than 5 dB of energy contrast'
    );
  }
}

/** The batch result is complete before any of these columns are reused. */
export function withBatchFrames(recognizeBatch) {
  return withFrameStorage((frameStorage) =>
    recognizeBatch({ framePitch: true, frameStorage })
  );
}

function serial(samples, sampleRate, settings, level, unsplit) {
  if (!unsplit && usesWordPhrases(sampleRate, settings)) {
    return recognizeWordPhrases(samples, sampleRate, settings);
  }
  return usesWordDecoder(settings)
    ? withBatchFrames((options) =>
        decodeBatch(samples, sampleRate, settings, level, options)
      )
    : decodeBatch(samples, sampleRate, settings, level);
}

function decodeBatch(samples, sampleRate, settings, level, wordOptions) {
  let search;
  if (
    wordOptions &&
    level === 'low' &&
    samples.length > WIDE_SEARCH_SECONDS * sampleRate
  ) {
    search =
      settings.languages.length === 1
        ? HMM_LOW_BATCH_SEARCH
        : HMM_LOW_MULTILINGUAL_SEARCH;
  }
  const { decoded, input, rate } = decodeRecognitionAudio(
    samples,
    sampleRate,
    settings,
    level,
    undefined,
    search ? { ...wordOptions, search } : wordOptions
  );
  checkNoise(decoded, samples.length / sampleRate);
  if (!heardSpeech(decoded, settings.minVoiced, settings.whisper)) {
    return emptyRecognition(settings.nbest, settings.segments);
  }
  return recognizeDecoded(decoded, input, rate, settings, level, 'batch');
}

function pieces(samples, sampleRate, options, settings) {
  // Custom stages observe the complete input. The single-language
  // telephone frontend already segments its own word stream.
  const words = usesWordDecoder(settings);
  if (
    Object.keys(settings.stages).length ||
    (settings.profile && !words) ||
    usesWordPhrases(sampleRate, settings)
  ) {
    return [];
  }
  // Allow a language change even on short clips. For a single language
  // keep utterance-wide normalization below the usual ten-second limit.
  const multilingual = words && settings.languages.length > 1;
  const cuts = pauseCuts(samples, sampleRate, multilingual ? 0 : undefined);
  const input =
    cuts.length > 1 && !samples.subarray ? Array.from(samples) : samples;
  return cuts.slice(1).map((end, i) => {
    const start = cuts[i];
    const seconds = start / sampleRate;
    return {
      samples: input.subarray
        ? input.subarray(start, end)
        : input.slice(start, end),
      sampleRate,
      seconds,
      options: {
        ...options,
        whisper: decoderOptions(settings, 'low', seconds).whisper,
      },
    };
  });
}

function merge(results, jobs, { nbest, segments }) {
  const result = emptyRecognition(nbest, segments);
  for (const [i, part] of results.entries()) {
    aggregate(
      result,
      translated(part, jobs[i].seconds, result.words.length),
      nbest - 1
    );
  }
  result.languages = languageShares(result.words);
  return result;
}

function runPiece(job, kernels) {
  const settings = recognitionSettings({ ...job.options, kernels });
  const level = settings.level === 'auto' ? 'medium' : settings.level;
  return serial(job.samples, job.sampleRate, settings, level);
}

function decodePieces(jobs, settings, samples, sampleRate, level) {
  try {
    return merge(
      jobs.map((job) => runPiece(job, settings.kernels)),
      jobs,
      settings
    );
  } catch (error) {
    return retryLowContrast(error, samples, sampleRate, settings, level);
  }
}

function retryLowContrast(error, samples, sampleRate, settings, level) {
  if (!(error instanceof LowContrastError) || !usesWordDecoder(settings)) {
    throw error;
  }
  // A pause may isolate steady background sound. Apply the same noise
  // gate to the intact utterance before rejecting the recording.
  settings.profile?.('Retry unsplit after low contrast', 0);
  return serial(samples, sampleRate, settings, level, true);
}

export function recognize(samples, sampleRate, options = {}) {
  if (options.threads === 'auto' || options.threads > 1) {
    return recognizeAsync(samples, sampleRate, options);
  }
  checkAudio(samples, sampleRate);
  const settings = recognitionSettings(options);
  const level = settings.level === 'auto' ? 'medium' : settings.level;
  const jobs = options.unsplit
    ? []
    : pieces(samples, sampleRate, options, settings);
  return jobs.length
    ? decodePieces(jobs, settings, samples, sampleRate, level)
    : serial(samples, sampleRate, settings, level, options.unsplit);
}

async function parallelDecode(samples, sampleRate, settings, level, pool) {
  const { input, rate, options } = decodeInput(
    samples,
    sampleRate,
    settings,
    level
  );
  let decoded = await audioToIpaParallel(
    input,
    rate,
    { ...options, sourceRate: sampleRate, lattice: settings.rescoring },
    pool
  );
  checkNoise(decoded, samples.length / sampleRate);
  if (!heardSpeech(decoded, settings.minVoiced, settings.whisper)) {
    return emptyRecognition(settings.nbest, settings.segments);
  }
  if (settings.rescoring && decoded.ipa) {
    const preparation = planRescoring(decoded);
    const scores = await pool.run('rescore', preparation.jobs, scoreJob);
    decoded = applyRescoring(decoded, preparation, scores, RESCORING_WEIGHT);
  }
  return recognizeDecoded(decoded, input, rate, settings, level, 'parallel');
}

function localPieces(pool, settings) {
  // Share one multilingual dictionary on the calling thread to bound
  // memory. Profiler and trace callbacks cannot cross the worker boundary.
  return (
    pool.size === 1 ||
    settings.profile ||
    settings.trace ||
    (usesWordDecoder(settings) && settings.languages.length > 1)
  );
}

export async function recognizeAsync(samples, sampleRate, options = {}) {
  checkAudio(samples, sampleRate);
  const kernels = options.kernels ?? (await createRecognitionEngine(options));
  const settings = recognitionSettings({ ...options, kernels });
  const level = settings.level === 'auto' ? 'medium' : settings.level;
  const pool = createRecognitionPool({
    threads: kernels.threads,
    engine: kernels.name,
  });
  try {
    const workerOptions = { ...options, unsplit: true };
    delete workerOptions.kernels;
    const jobs = options.unsplit
      ? []
      : pieces(samples, sampleRate, workerOptions, settings);
    if (jobs.length) {
      if (localPieces(pool, settings)) {
        return decodePieces(jobs, settings, samples, sampleRate, level);
      }
      const lexicons = registeredLexicons();
      try {
        const results = await pool.run(
          'audio',
          jobs,
          (job) => runPiece(job, kernels),
          lexicons.length ? { lexicons } : undefined
        );
        return merge(results, jobs, settings);
      } catch (error) {
        return retryLowContrast(error, samples, sampleRate, settings, level);
      }
    }
    if (
      pool.size === 1 ||
      Object.keys(settings.stages).length ||
      settings.profile ||
      usesWordDecoder(settings)
    ) {
      return serial(samples, sampleRate, settings, level, options.unsplit);
    }
    return await parallelDecode(samples, sampleRate, settings, level, pool);
  } finally {
    await pool.close();
  }
}
