/** Track a stable speaker in voiced time and compare recent audio with the fit. Unlicense. */
import { quantile, retainedWeight, semitones } from './numerics.js';
import { foldErrors, refit, refitWithoutFold } from './refine.js';

// Normalize the exponential weights over the recorded voiced time so
// a short initial fit cannot dominate for the whole half-life.
function tempoWeight(tokens, elapsed, voiced, halfLife) {
  if (
    elapsed <= 0 ||
    !tokens.some(({ durationRatio }) => Number.isFinite(durationRatio))
  ) {
    return 0;
  }
  const weight = (seconds) => -Math.expm1((-Math.LN2 * seconds) / halfLife);
  return weight(elapsed) / weight(voiced);
}

function tractChanged(head, pitch, median, tractLength) {
  if (pitch.length < 300) {
    return false;
  }
  const shifted = (length) =>
    Math.abs(length / head.vocalTractLength - 1) > 0.08;
  // Each new measurement already covers at least three voiced seconds.
  // Do not wait for another overlapping window when an independent
  // pitch shift corroborates this tract change.
  return (
    shifted(median) ||
    (shifted(tractLength) &&
      Math.abs(
        semitones(quantile(pitch.slice(-100).map(({ f0 }) => f0)), head.pitch)
      ) > 4)
  );
}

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
  let initialRate;
  let foldHeads;
  let foldOffset;
  let tokensThrough;
  let hasVoiced;

  function clear() {
    pitch = [];
    recentDistances = [];
    tractReadings = [];
    baseline = Infinity;
    observedVoiced = 0;
    averaged = null;
    initialRate = null;
    foldHeads = null;
    foldOffset = 0;
    tokensThrough = 0;
    hasVoiced = false;
  }

  function smooth(voice, tokens, voiced) {
    const latest = refit(voice, tokens);
    const elapsed = voiced - observedVoiced;
    const retain = retainedWeight(elapsed, halfLife);
    observedVoiced = voiced;
    // Start with the measured phone timing, even when a joint acoustic
    // step kept the previous voice. Only an accepted proposal is audible.
    averaged ??= {
      ...voice.head,
      speechRate: initialRate ?? voice.head.speechRate,
    };
    const fraction = tempoWeight(tokens, elapsed, voiced, halfLife);
    function blend(previous, measurement) {
      const result = Object.fromEntries(
        Object.keys(previous).map((key) => [
          key,
          previous[key] * retain + measurement[key] * (1 - retain),
        ])
      );
      result.speechRate =
        previous.speechRate +
        fraction * (measurement.speechRate - previous.speechRate);
      return result;
    }
    const head = blend(averaged, latest.head);
    if (fraction) {
      profile?.(
        `Speaker rate ${latest.head.speechRate} from ${tokens.length} tokens weighted to ${head.speechRate} at ${voiced}s`
      );
    }
    // Track the same estimate in each delete-one fold. Keep the global
    // token index across windows and skip repeated observations.
    foldHeads ??= Array(4).fill(averaged);
    foldHeads = foldHeads.map((previous, fold) =>
      blend(previous, refitWithoutFold(voice, tokens, fold, foldOffset))
    );
    foldOffset = (foldOffset + tokens.length) % 4;
    averaged = head;
    return {
      candidate: { ...latest, head },
      uncertainty: foldErrors(foldHeads),
    };
  }

  clear();
  return {
    clear,
    start(
      distance,
      voiced,
      { folds, count = 0, through = 0, measuredRate } = {}
    ) {
      clear();
      initialRate = measuredRate;
      foldHeads = folds;
      foldOffset = count % 4;
      tokensThrough = through / sampleRate;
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
      profile?.(`Speaker median pitch ${median} Hz against ${reference} Hz`);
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
        if (tractChanged(voice.head, pitch, median, tractLength)) {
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
      return fresh.length ? smooth(voice, fresh, voiced) : null;
    },
  };
}
