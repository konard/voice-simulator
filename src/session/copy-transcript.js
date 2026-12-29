/** Align a known transcript with the recording using a waveguide draft. */
import { fitVoice } from '../analysis/voice-fit.js';
import { utteranceTimeline } from '../articulation/timeline.js';
import { resample } from '../audio/resample.js';
import { textToIpa } from '../g2p/index.js';
import { formatIpa } from '../ipa/parse.js';
import { dtw } from '../metrics/dtw.js';
import { mfcc, METRIC_DEFAULTS } from '../metrics/spectrum.js';
import { loadVoice, saveVoice } from '../voice-file.js';
import { DRAFT_RATE, renderDraft } from './copy-prosody.js';
import { planRecording } from './score.js';
import { groupPhones, phoneDuration, sampleTrack, warpPlan } from './warp.js';

// Cepstral mean subtraction removes the fixed difference in colour
// between microphone and model. Retain the relative level of pauses.
function features(samples, rate) {
  const rows = mfcc(samples, rate);
  const mean = new Float64Array(rows[0].length);
  for (const row of rows) {
    for (let j = 0; j < row.length; j++) {
      mean[j] += row[j] / rows.length;
    }
  }
  return rows.map((row) => row.map((value, j) => value - mean[j]));
}

// A DTW path can assign several phones to a single frame, or put an
// entire preceding pause into a closure. Constrain estimated boundaries
// before warping. Reserve room for all subsequent releases and retain the
// end of a long closure so its burst stays with the following vowel.
export function transcriptSpans(groups, map, duration) {
  const limits = groups.map(({ start, end, parts }) => {
    const release = parts.reduce(
      (total, part) => total + (part.kind === 'release' ? part.duration : 0),
      0
    );
    // Keep one microsecond inside the limits when subtracting absolute times.
    const min = phoneDuration(end - start, release, 0, true) + 1e-6;
    const max = phoneDuration(end - start, release, Infinity, true) - 1e-6;
    return { min, max };
  });
  let remaining = limits.reduce((total, limit) => total + limit.min, 0);
  // For genuinely infeasible transcripts, preserve the measured anchors
  // and let warpPlan report its usual duration warnings.
  const feasible = remaining <= duration;
  let cursor = 0;
  return groups.map((group, i) => {
    const start = map(group.start);
    const end = map(group.end);
    if (!feasible) {
      return { start, end };
    }
    const { min, max } = limits[i];
    remaining -= min;
    const last = Math.min(duration - remaining, Math.max(end, cursor + min));
    const first = Math.max(cursor, last - max, Math.min(start, last - min));
    cursor = last;
    return { start: first, end: last };
  });
}

function align(plan, samples, sampleRate, seed) {
  const rate = Math.min(DRAFT_RATE, sampleRate);
  const draft = features(
    resample(renderDraft(plan, seed), DRAFT_RATE, rate),
    rate
  );
  const target = features(resample(samples, sampleRate, rate), rate);
  const { path } = dtw(draft, target);
  const times = new Float64Array(draft.length);
  const counts = new Uint32Array(draft.length);
  const { hop, window } = METRIC_DEFAULTS;
  for (const [i, j] of path) {
    times[i] += j * hop + window / 2;
    counts[i]++;
  }
  for (let i = 0; i < times.length; i++) {
    times[i] /= counts[i];
  }
  const duration = samples.length / sampleRate;
  // Preserve some of the planned duration even where DTW assigns several
  // phones to a single frame. warpPlan keeps stop releases intact.
  function map(t) {
    const measured = sampleTrack(times, (t - window / 2) / hop);
    return (
      0.75 * Math.min(measured, duration) +
      (0.25 * t * duration) / plan.duration
    );
  }
  const spans = transcriptSpans(groupPhones(plan.segments), map, duration);
  return warpPlan(plan, spans, { duration, byIndex: true });
}

export function useTranscript(samples, sampleRate, options) {
  const text = options.transcript;
  if (typeof text !== 'string' || !text.trim()) {
    throw new TypeError('Expected a nonempty transcript');
  }
  const { ipa, lang, words } = textToIpa(text, {
    lang: options.languages?.[0],
    markup: false,
  });
  const voice = saveVoice(
    options.voice
      ? loadVoice(options.voice)
      : fitVoice(samples, sampleRate, {
          transcript: text,
          language: lang,
          refine: false,
        }).head
  );
  const plan = planRecording(ipa, lang, voice, []);
  if (!groupPhones(plan.segments).length) {
    throw new RangeError('Transcript has no phones');
  }
  const timed =
    options.impose?.durations === false
      ? plan
      : align(plan, samples, sampleRate, options.seed ?? 1);
  const timeline = utteranceTimeline(timed, { words, language: lang });
  // These are supplied labels. Do not give them recognition confidence.
  return {
    voice,
    warnings: timed.warnings ?? [],
    transcriptPlan: timed,
    recognition: {
      text,
      ipa,
      voice,
      modes: [],
      languages: [{ language: lang, share: 1 }],
      words: timeline.words.map((word) => ({
        ...word,
        language: lang,
        confidence: 0,
      })),
      segments: groupPhones(timed.segments).map(({ token, start, end }) => ({
        ipa: formatIpa([token]),
        start,
        end,
        confidence: 0,
      })),
    },
  };
}
