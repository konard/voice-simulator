/** Resolve speaker noise and measured phonation in copy synthesis. Unlicense. */
import { resample } from '../audio/resample.js';
import { DEFAULT_HEAD } from '../head-config.js';
import { logSpectralDistance } from '../metrics/distortion.js';
import { loadVoice, saveVoice } from '../voice-file.js';
import {
  applyPitch,
  DRAFT_RATE,
  matchLoudness,
  renderDraft,
} from './copy-prosody.js';
import { planRecording } from './score.js';
import { warpPlan } from './warp.js';

const sourceKeys = [
  'tenseness',
  'breathiness',
  'jitter',
  'shimmer',
  'aspirationLevel',
];

export function modalSource(voice) {
  const loaded = loadVoice(voice);
  for (const key of sourceKeys) {
    loaded.head[key] = DEFAULT_HEAD[key];
  }
  return saveVoice(loaded);
}

// The acoustic fit can attribute turbulent consonants and irregular modes
// to the folds. The score already models those noises. Audition both sources
// on the same pitch contour. In whispery speech the gain correction can
// amplify turbulence, so compare the level-matched drafts in that case.
export function chooseSource(
  { voice, recognition },
  samples,
  sampleRate,
  seed,
  { trace, impose, onAlternative } = {}
) {
  const { ipa, languages, modes, segments } = recognition;
  const modal = modalSource(voice);
  const duration = samples.length / sampleRate;
  const probe = samples.slice(0, 5 * sampleRate);
  const reference = resample(probe, sampleRate, DRAFT_RATE);
  const fitAspiration =
    impose?.loudness !== false &&
    modes.some(
      (span) =>
        span.phonation?.whisper === 0.5 &&
        span.start < probe.length / sampleRate
    ) &&
    !modes.some((span) => span.phonation?.whisper === 1);
  function distance(candidate) {
    const plan = warpPlan(
      planRecording(ipa, languages[0]?.language, candidate, modes),
      segments ?? [],
      { duration }
    );
    plan.duration = Math.min(plan.duration, probe.length / sampleRate);
    plan.frameCount = Math.min(
      plan.frameCount,
      Math.ceil(plan.duration * plan.frameRate) + 1
    );
    applyPitch(
      plan,
      probe,
      sampleRate,
      modes,
      fitAspiration && impose?.voicing !== false
    );
    if (fitAspiration) {
      matchLoudness(plan, probe, sampleRate, seed);
    }
    return logSpectralDistance(reference, renderDraft(plan, seed), DRAFT_RATE);
  }
  const modalError = distance(modal);
  const fittedError = distance(voice);
  const selected = modalError < fittedError ? modal : voice;
  // The whispery source halves pulse amplitude and adds 6 dB of noise.
  // Audition the compensating gain using the same tract and mode spans.
  // This is a speaker-wide control, so leave full whispers alone.
  if (!fitAspiration) {
    return selected;
  }
  const quieter = loadVoice(selected);
  quieter.head.aspirationLevel *= 0.25;
  const candidate = saveVoice(quieter);
  const error = distance(candidate);
  trace?.({
    stage: 'copy-source',
    fittedError,
    modalError,
    quieterError: error,
  });
  if (error < Math.min(fittedError, modalError)) {
    onAlternative?.(selected);
    return candidate;
  }
  return selected;
}

// Matching spectra can obscure syllable boundaries. Prefer the lower
// spectral error on ties, or when neither replay yields aligned syllables.
export function selectTimedSource(quieter, standard, trace) {
  const quieterMs = quieter.metrics.timingError;
  const standardMs = standard.metrics.timingError;
  const reducedAspiration = (quieterMs ?? Infinity) <= (standardMs ?? Infinity);
  trace?.({ stage: 'copy-timing', quieterMs, standardMs, reducedAspiration });
  return reducedAspiration ? quieter : standard;
}
