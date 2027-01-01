/** Audio to timed IPA through the simulator's own articulatory controls. Unlicense. */
import { speechGroups } from './speech-syllables.js';
import { alignPhones } from './phone-alignment.js';
import { fitVoice } from '../analysis/voice-fit.js';
import { NoVoicedSpeechError } from '../analysis/voice-fit-statistics.js';
import { DEFAULT_HEAD, normalizeHeadConfig } from '../head-config.js';
import { parseIpa } from '../ipa/parse.js';
import { syllabifyTokens } from '../ipa/syllables.js';
import { buildCodebook, buildCodebookWithRenderer } from './codebook.js';
import { codebookQueries, codebookQueriesParallel } from './codebook-jobs.js';
import { decoderLanguage, decoderTemplates } from './decode-model.js';
import { pathArcs } from './decode-search.js';
import { prepareDecode } from './decode-spans.js';
import { DECODE_WEIGHTS } from './decode-weights.js';
import { DECODE_WEIGHTS as RENDERED_WEIGHTS } from './rendered-decode-weights.js';
import { trackBatchFormants } from './formants.js';
import {
  analyzeFrameHops,
  analyzeFrames,
  FRONTEND_DEFAULTS,
  workingRate,
} from './frontend.js';
import { invertArticulation } from './inversion.js';
import { findLandmarks } from './landmarks.js';
import { measure } from './profile.js';
import { trackPitch, trackPitchHops } from './pitch.js';
import {
  clipWhisperSpans,
  findWhisper,
  whisperAt,
  whisperTones,
} from './whisper.js';
import {
  whisperModeSpans,
  whisperVoicing,
  wrapWhisperIpa,
} from './whisper-result.js';
import { createWhisperScorer } from './whisper-decode.js';
import { whisperFormantFrames, whisperRowAt } from './whisper-spectrum.js';

export function decoderWhisperSpans(whisper) {
  if (whisper !== 'auto' && whisper !== false && !Array.isArray(whisper)) {
    throw new TypeError('whisper must be "auto", false, or a list of spans');
  }
  const spans = Array.isArray(whisper)
    ? whisper
        .map(({ start, end, confidence = 1 }) => {
          if (
            !Number.isFinite(start) ||
            start < 0 ||
            !Number.isFinite(end) ||
            end <= start ||
            !Number.isFinite(confidence) ||
            confidence < 0 ||
            confidence > 1
          ) {
            throw new RangeError('invalid whisper span');
          }
          return { start, end, confidence };
        })
        .sort((a, b) => a.start - b.start)
    : whisper;
  if (
    Array.isArray(spans) &&
    spans.some((span, i) => i > 0 && spans[i - 1].end > span.start)
  ) {
    throw new RangeError('whisper spans must not overlap');
  }
  return spans;
}

export function decoderSettings(sampleRate, options) {
  const { beam = 32, nbest = 1, whisper = 'auto' } = options;
  if (
    !Number.isSafeInteger(beam) ||
    beam < 1 ||
    !Number.isSafeInteger(nbest) ||
    nbest < 1 ||
    nbest > 10
  ) {
    throw new RangeError(
      'Expected a positive integer beam and an nbest from 1 to 10'
    );
  }
  return {
    profile: options.profile,
    kernels: options.kernels,
    fitVoice: !options.voice,
    beam,
    nbest,
    lattice: options.lattice ?? true,
    whisper: decoderWhisperSpans(whisper),
    weights:
      options.renderedSeeds === 'tuned' ? RENDERED_WEIGHTS : DECODE_WEIGHTS,
    rate: workingRate(
      sampleRate,
      options.rate === undefined
        ? null
        : workingRate(Math.min(sampleRate, options.rate))
    ),
    hop: options.hop ?? 0.005,
    language: measure(options.profile, 'Decoder setup', () =>
      decoderLanguage(options)
    ),
    calibrated: options.renderedSeeds === undefined,
    alignmentCache: new WeakMap(),
    multilingual: options.languages?.length > 1,
    articulationOffsets: options.articulationOffsets,
  };
}

const books = new Map();

export function decoderCodebook(voice, kernels) {
  const renderer = kernels?.renderer;
  const key = JSON.stringify([voice, Boolean(renderer)]);
  if (!books.has(key)) {
    if (books.size >= 4) {
      books.delete(books.keys().next().value);
    }
    // Bound cold-start work. The tuning-sentence comparison in experiments/
    // issue-66-codebook-size.mjs measures this table against larger ones.
    books.set(
      key,
      buildCodebookWithRenderer(
        voice,
        { size: 256, cache: new Map() },
        renderer
      )
    );
  }
  return books.get(key);
}

export function fitDecoderVoice(
  samples,
  sampleRate,
  language,
  fallback,
  settings = {},
  frontEnd
) {
  try {
    return fitVoice(
      samples,
      sampleRate,
      {
        refine: false,
        sourceDiagnostics: false,
        language,
        profile: settings.profile,
        kernels: settings.kernels,
      },
      frontEnd
    ).head;
  } catch (error) {
    if (error instanceof NoVoicedSpeechError) {
      return fallback;
    }
    throw error;
  }
}

export function decodeFrontEnd(samples, sampleRate, settings) {
  const { profile } = settings;
  const canReuseFitFrames =
    settings.fitVoice &&
    settings.hop === 0.01 &&
    samples instanceof Float32Array &&
    settings.rate === sampleRate &&
    sampleRate === workingRate(sampleRate) &&
    samples.length <= FRONTEND_DEFAULTS.maxSeconds * sampleRate;
  const { frames, fitFrames } = measure(profile, 'Front end', () => {
    if (canReuseFitFrames) {
      const { coarse, fine } = analyzeFrameHops(samples, sampleRate);
      return { frames: coarse, fitFrames: fine };
    }
    return { frames: analyzeFrames(samples, sampleRate, settings) };
  });
  const options = { kernels: settings.kernels };
  const { pitch, fitPitch } = measure(profile, 'Pitch', () =>
    fitFrames
      ? trackPitchHops({ fine: fitFrames, coarse: frames }, options)
      : { pitch: trackPitch(frames, options) }
  );
  const whisperSpans =
    settings.whisper === 'auto'
      ? findWhisper(samples, sampleRate, frames, pitch)
      : clipWhisperSpans(settings.whisper || [], samples.length / sampleRate);
  return { frames, pitch, whisperSpans, fitFrames, fitPitch };
}

function decoderFitFrontEnd(samples, sampleRate, frontEnd) {
  const { frames, fitFrames, fitPitch } = frontEnd;
  if (fitFrames) {
    return { frames: fitFrames, pitch: fitPitch };
  }
  // Voice fitting uses the default hop and rate and inspects at most 30 seconds.
  if (
    samples instanceof Float32Array &&
    frames.hop === FRONTEND_DEFAULTS.hop &&
    frames.rate === sampleRate &&
    frames.rate === workingRate(sampleRate) &&
    samples.length <= FRONTEND_DEFAULTS.maxSeconds * sampleRate
  ) {
    return frontEnd;
  }
  return undefined;
}

function prepareAnalysis(
  samples,
  sampleRate,
  options,
  settings,
  frontEnd = decodeFrontEnd(samples, sampleRate, settings)
) {
  const { frames, pitch, whisperSpans } = frontEnd;
  const hasSpeech = frames.speech.subarray(0, frames.count).some(Boolean);
  const voice = options.voice
    ? normalizeHeadConfig(options.voice)
    : hasSpeech
      ? fitDecoderVoice(
          samples,
          sampleRate,
          settings.language.language,
          DEFAULT_HEAD,
          settings,
          decoderFitFrontEnd(samples, sampleRate, frontEnd)
        )
      : DEFAULT_HEAD;
  const spectralFrames = whisperFormantFrames(frames, whisperSpans);
  const { profile } = settings;
  const formants = measure(profile, 'Formants', () =>
    trackBatchFormants(spectralFrames, {
      pitch,
      vocalTractLength: voice.vocalTractLength,
    })
  );
  const landmarks = measure(profile, 'Landmarks', () => findLandmarks(frames));
  const codebook = measure(profile, 'Codebook setup', () =>
    hasSpeech
      ? decoderCodebook(voice, settings.kernels)
      : buildCodebook(voice, { size: 1 })
  );
  return {
    frames,
    spectralFrames,
    whisperSpans,
    pitch,
    formants,
    landmarks,
    voice,
    codebook,
    renderedSeeds: Boolean(options.renderedSeeds),
  };
}

function finishAnalysis(analysis, profile, query) {
  const {
    frames,
    spectralFrames,
    whisperSpans,
    pitch,
    formants,
    landmarks,
    voice,
    codebook,
  } = analysis;
  const articulation = measure(profile, 'Inversion', () =>
    invertArticulation(spectralFrames, {
      renderedSeeds: analysis.renderedSeeds,
      equalize: false,
      voice,
      pitch,
      formants,
      codebook,
      query,
    })
  );
  return {
    frames,
    whisperSpans,
    tracks: { pitch, formants, landmarks, articulation },
    voice,
  };
}

export function analyzeForDecode(
  samples,
  sampleRate,
  options,
  settings,
  frontEnd
) {
  const analysis = prepareAnalysis(
    samples,
    sampleRate,
    options,
    settings,
    frontEnd
  );
  const { spectralFrames, codebook, voice } = analysis;
  const { kernels, profile } = settings;
  // Rendered spectra replace the normal LPC queries. Inversion can still
  // query the whisper table directly for mixed-phonation recordings.
  if (analysis.renderedSeeds) {
    return finishAnalysis(analysis, profile);
  }
  const query = measure(profile, 'Codebook search', () =>
    codebookQueries(spectralFrames, codebook, voice, kernels, profile)
  );
  return finishAnalysis(analysis, profile, query);
}

export async function analyzeForDecodeParallel(
  samples,
  sampleRate,
  options,
  settings,
  frontEnd,
  pool
) {
  const analysis = prepareAnalysis(
    samples,
    sampleRate,
    options,
    settings,
    frontEnd
  );
  const { spectralFrames, codebook, voice } = analysis;
  if (analysis.renderedSeeds) {
    return finishAnalysis(analysis, settings.profile);
  }
  const query = await codebookQueriesParallel(
    spectralFrames,
    codebook,
    voice,
    settings.kernels,
    pool
  );
  return finishAnalysis(analysis, settings.profile, query);
}

export function prepareIpaDecode(
  analysis,
  settings,
  bounds,
  templatesForTime,
  spanPool
) {
  const { frames, tracks, voice } = analysis;
  const templates = decoderTemplates(
    voice,
    settings.language.symbols,
    settings.articulationOffsets
  );
  const { whisperSpans = [] } = analysis;
  if (
    settings.calibrated &&
    // An explicit span between sample centres has no acoustic effect.
    !whisperSpans.some(
      ({ start, end }) =>
        whisperRowAt(frames, start) < whisperRowAt(frames, end)
    ) &&
    !settings.articulationOffsets &&
    !settings.multilingual
  ) {
    // The acoustic alignment reads the mel frames directly. Waiting for
    // the additional inversion lag can push a revised edge past its deadline.
    const range = bounds?.open
      ? { ...bounds, to: tracks.pitch.committed * frames.hop }
      : bounds;
    const aligned = alignPhones(
      analysis,
      settings.language,
      range,
      settings.alignmentCache,
      templates
    );
    if (aligned) {
      return { templates, prepared: aligned };
    }
  }
  const whisperScore = createWhisperScorer(
    frames,
    whisperSpans,
    templates,
    settings,
    voice
  );
  const prepared = prepareDecode(
    frames,
    tracks.landmarks,
    tracks.articulation,
    templates,
    bounds ?? {
      from: frames.startTime,
      to: frames.startTime + frames.sampleCount / frames.rate,
    },
    { templatesForTime, whisperSpans, whisperScore, spanPool }
  );
  return { templates, prepared };
}

function phoneIpa(ipa, long, language) {
  return long && language.long.has(ipa) ? `${ipa}ː` : ipa;
}

export function segmentsOf(path, times, templates, language) {
  return pathArcs(path).map(
    ({ unit, from, to, pause, cost, confidence, long = false }) => {
      const start = times[from];
      const end = times[to];
      const template = templates[unit];
      return {
        ipa: pause ? '' : phoneIpa(template.ipa, long, language),
        kind: pause ? 'pause' : template.kind,
        start,
        end,
        confidence,
        long,
        cost,
      };
    }
  );
}

export function syllablesOf(segments, language, path) {
  const syllables = [];
  let first = 0;
  while (first < segments.length) {
    if (segments[first].kind === 'pause') {
      first++;
      continue;
    }
    let end = first + 1;
    while (end < segments.length && segments[end].kind !== 'pause') {
      end++;
    }
    const tokens = segments
      .slice(first, end)
      .map(({ ipa }) => parseIpa(ipa).tokens[0]);
    let start = first;
    for (const syllable of path
      ? speechGroups(path.slice(first, end), language)
      : syllabifyTokens(tokens, { language })) {
      const afterLast = start + syllable.length;
      syllables.push({
        ipa: joinSegments(segments.slice(start, afterLast)),
        start: segments[start].start,
        end: segments[afterLast - 1].end,
        segments: [start, afterLast],
      });
      start = afterLast;
    }
    first = end;
  }
  return syllables;
}

export function joinSegments(segments) {
  return segments.map(({ ipa }) => ipa).join('');
}

export function latticeOf(times, edges, templates, language) {
  return {
    times,
    edges: edges.map(({ from, to, unit, pause, cost, long }) => ({
      from,
      to,
      ipa: pause ? '' : phoneIpa(templates[unit].ipa, long, language),
      cost,
    })),
  };
}

function addWhisperTones(segments, syllables, spans, frames) {
  const meanDuration =
    syllables.reduce(
      (sum, syllable) => sum + syllable.end - syllable.start,
      0
    ) / syllables.length;
  for (const syllable of syllables) {
    const {
      start,
      end,
      segments: [from, to],
    } = syllable;
    const sounds = segments.slice(from, to);
    const first = sounds.findIndex(({ kind }) => kind === 'vowel');
    const vowel = first >= 0 ? sounds[first] : undefined;
    if (vowel && whisperAt(spans, (start + end) / 2)) {
      syllable.tones = whisperTones(frames, {
        start,
        end,
        vowelStart: vowel.start,
        meanDuration,
      });
      const carrier =
        from + sounds.findLastIndex(({ kind }) => kind === 'vowel');
      segments[carrier] = {
        ...segments[carrier],
        whispered: true,
        tones: syllable.tones,
      };
    }
  }
}

export function syllablesWithWhisper(segments, language, spans, frames, path) {
  const syllables = syllablesOf(segments, language, path);
  if (language === 'zh') {
    addWhisperTones(segments, syllables, spans, frames);
  }
  return syllables;
}

export function normalizeReadingConfidence(readings) {
  const minimum = Math.min(...readings.map(({ cost }) => cost));
  const total = readings.reduce(
    (sum, { cost }) => sum + Math.exp(minimum - cost),
    0
  );
  for (const item of readings) {
    item.confidence = Math.exp(minimum - item.cost) / total;
  }
}

export function resultOf(
  analysis,
  settings,
  prepared,
  templates,
  search,
  { prefix = [], lattice } = {}
) {
  const { times } = prepared;
  const { language } = settings;
  const spans = analysis.whisperSpans ?? [];
  const annotate = (segments) =>
    whisperVoicing(segments, analysis.frames, spans, prefix.length);
  const formatted = (segments) =>
    wrapWhisperIpa(segments, whisperModeSpans(segments, spans));
  const prefixCost = prefix.reduce((sum, { cost }) => sum + cost, 0);
  const nbest = [];
  for (const path of search.paths) {
    const segments = annotate(
      prefix.concat(segmentsOf(path, times, templates, language))
    );
    const ipa = formatted(segments);
    // Whisper cues can map two different stops to the same final IPA.
    // Search paths are cheapest first. Keep that timing and normalize
    // confidence only over distinct readings (at most ten).
    if (spans.length && nbest.some((reading) => reading.ipa === ipa)) {
      continue;
    }
    nbest.push({
      ipa,
      cost: prefixCost + path.cost,
      confidence: 0,
      segments,
    });
  }
  if (!nbest.length && prefix.length) {
    nbest.push({
      ipa: formatted(prefix),
      cost: prefixCost,
      confidence: 0,
      segments: prefix.slice(),
    });
  }
  normalizeReadingConfidence(nbest);
  const { ipa = '', segments = [] } = nbest[0] ?? {};
  const syllables = syllablesWithWhisper(
    segments,
    language.language,
    spans,
    analysis.frames,
    prepared.path
  );
  return {
    ipa,
    segments,
    syllables,
    modes: whisperModeSpans(segments, spans),
    nbest,
    language: language.language,
    ...(settings.lattice && {
      lattice: lattice ?? latticeOf(times, search.edges, templates, language),
    }),
    ...analysis,
  };
}
