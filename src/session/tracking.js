/** Track a stable speaker in voiced time and compare recent audio with the fit. Unlicense. */
import { quantile, retainedWeight, semitones } from './numerics.js';
import { refit } from './refine.js';

export function createSpeakerTracking({
  sampleRate,
  halfLife,
  driftFactor,
  profile,
}) {
  let pitch;
  let recentDistances;
  let tractReadings;
  let baseline;
  let observedVoiced;
  let averaged;
  let tokensThrough;
  let hasVoiced;

  function clear() {
    pitch = [];
    recentDistances = [];
    tractReadings = [];
    baseline = Infinity;
    observedVoiced = 0;
    averaged = null;
    tokensThrough = 0;
    hasVoiced = false;
  }

  function smooth(voice, tokens, voiced) {
    const latest = refit(voice, tokens);
    const elapsed = voiced - observedVoiced;
    const retain = retainedWeight(elapsed, halfLife);
    observedVoiced = voiced;
    averaged ??= voice.head;
    const head = Object.fromEntries(
      Object.keys(averaged).map((key) => [
        key,
        averaged[key] * retain + latest.head[key] * (1 - retain),
      ])
    );
    // The first few syllables need not represent the speaking tempo.
    // Normalize the exponential weights over the recorded voiced time so
    // a short initial fit cannot dominate for the whole half-life.
    head.speechRate = averaged.speechRate;
    if (
      elapsed > 0 &&
      tokens.some(({ durationRatio }) => Number.isFinite(durationRatio))
    ) {
      const weight = (seconds) => -Math.expm1((-Math.LN2 * seconds) / halfLife);
      const fraction = weight(elapsed) / weight(voiced);
      head.speechRate =
        averaged.speechRate +
        fraction * (latest.head.speechRate - averaged.speechRate);
      profile?.(
        `Speaker rate ${latest.head.speechRate} weighted to ${head.speechRate} at ${voiced}s`
      );
    }
    averaged = head;
    return { ...latest, head };
  }

  clear();
  return {
    clear,
    start(distance, voiced) {
      clear();
      baseline = distance;
      observedVoiced = voiced;
    },
    get hasVoiced() {
      return hasVoiced;
    },
    addPitch(values) {
      if (values.length) {
        hasVoiced = true;
        pitch = pitch.concat(values).slice(-300);
      }
    },
    pitchChanged(reference) {
      if (pitch.length < 300) {
        return false;
      }
      const median = quantile(pitch.map(({ f0 }) => f0));
      const change = Math.abs(semitones(median, reference)) > 4;
      if (change) {
        profile?.(`Speaker pitch shift from ${reference} to ${median} Hz`);
      }
      return change;
    },
    observe(
      { tokens, distance, tractLength, samples },
      voice,
      captured,
      voiced
    ) {
      hasVoiced = false;
      const time = captured / sampleRate;
      // Even an unchanged speaker can cross the threshold on an
      // isolated vowel mix. Use the median formant-spacing estimate in
      // the same three voiced seconds as the pitch test. Recognition
      // errors in the decoded phones do not enter either estimate.
      if (Number.isFinite(tractLength)) {
        tractReadings.push({ voiced, tractLength });
        tractReadings = tractReadings.filter((row) => row.voiced > voiced - 3);
        const median = quantile(tractReadings.map((row) => row.tractLength));
        profile?.(
          `Speaker tracking at ${time}s, tract ${voice.head.vocalTractLength} to ${tractLength} cm, median ${median} cm`
        );
        if (
          pitch.length >= 300 &&
          Math.abs(median / voice.head.vocalTractLength - 1) > 0.08
        ) {
          return { speakerChanged: true };
        }
      }
      recentDistances.push({ time, distance });
      recentDistances = recentDistances.filter(
        (entry) => entry.time > time - 5
      );
      const mean =
        recentDistances.reduce((sum, entry) => sum + entry.distance, 0) /
        recentDistances.length;
      if (recentDistances.length >= 5 && mean > baseline * driftFactor) {
        return { drift: true };
      }
      const from = (captured - samples.length) / sampleRate;
      const fresh = tokens.filter(({ end }) => from + end > tokensThrough);
      tokensThrough = time;
      return fresh.length ? { candidate: smooth(voice, fresh, voiced) } : null;
    },
  };
}
