/** Resolve speaker noise and measured phonation in copy synthesis. Unlicense. */
import { resample } from '../audio/resample.js';
import { DEFAULT_HEAD } from '../head-config.js';
import { logSpectralDistance } from '../metrics/distortion.js';
import { loadVoice, saveVoice } from '../voice-file.js';
import { applyPitch, DRAFT_RATE, renderDraft } from './copy-prosody.js';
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
// on the same pitch contour before imposing voicing breaks or gain.
export function chooseSource(
  { voice, recognition },
  samples,
  sampleRate,
  seed
) {
  const { ipa, languages, modes, segments } = recognition;
  const modal = modalSource(voice);
  const duration = samples.length / sampleRate;
  const probe = samples.slice(0, 5 * sampleRate);
  const reference = resample(probe, sampleRate, DRAFT_RATE);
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
    applyPitch(plan, probe, sampleRate, modes, false);
    return logSpectralDistance(reference, renderDraft(plan, seed), DRAFT_RATE);
  }
  return distance(modal) < distance(voice) ? modal : voice;
}
