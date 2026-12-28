/** Conservative pause sound cues, issue 71. Unlicense. */
import { analyzeFrames, analyzePitchFrames } from './frontend.js';
import { trackPitchFrames } from './pitch.js';
import { trackFormants } from './formants.js';
import { quantile } from './mode-features.js';

// Compare equal portions of the envelope. Its slope survives gain changes,
// unlike a threshold on absolute microphone level.
function levelChange(energy, active) {
  const n = Math.ceil(active.length / 4);
  const level = (indices) => quantile(indices.map((t) => energy[t]));
  return level(active.slice(-n)) - level(active.slice(0, n));
}

function sighStart(frames, pitch, active, first, peak) {
  const { hop, energy } = frames;
  const duration = active.length * hop;
  if (duration < 0.5 || duration > 1.1 || levelChange(energy, active) > -5) {
    return null;
  }
  // The breathy vowel is weakly periodic. A noisy inhale must precede
  // it, below the active threshold but above the pause background.
  const strength = quantile(active.map((t) => pitch.strength[t]));
  if (strength < 0.5 || strength > 0.94) {
    return null;
  }
  const lead = [];
  for (
    let t = Math.max(first, active[0] - Math.round(0.5 / hop));
    t < active[0];
    t++
  ) {
    if (
      energy[t] >= peak - 42 &&
      energy[t] < peak - 15 &&
      pitch.strength[t] < 0.6
    ) {
      lead.push(t);
    }
  }
  return lead.length * hop >= 0.18 && levelChange(energy, lead) > 2
    ? lead[0]
    : null;
}

// Short transients can be word edges. Require room on either side,
// and a single compact burst for a click or two bursts for a cough.
function noiseSound(active, frames, duration, pitch, bounds) {
  const { hop, energy } = frames;
  if (
    duration < 0.12 &&
    duration >= 0.02 &&
    active[0] - bounds.first >= 0.04 / hop &&
    bounds.last - active.at(-1) >= 0.04 / hop &&
    quantile(active.map((t) => pitch.strength[t])) < 0.25
  ) {
    return 'click';
  }
  if (duration < 0.3 || duration > 0.7) {
    return undefined;
  }
  const gap = active.findIndex(
    (t, i) => i && (t - active[i - 1] - 1) * hop >= 0.03
  );
  if (gap * hop >= 0.08 && (active.length - gap) * hop >= 0.08) {
    return 'cough';
  }
  return levelChange(energy, active) < -2 ? 'exhale' : 'inhale';
}

function voicedSound(active, voiced, pitch, formants) {
  // An oral-to-nasal closure lowers the first formant. A throat clear
  // adds irregular pulses, while a filled pause holds a steady vowel.
  const f1 = (indices) =>
    quantile(indices.map((t) => formants.frequency[t * 4]));
  const n = Math.floor(active.length / 3);
  const onset = f1(active.slice(0, n));
  const coda = f1(active.slice(-n));
  const regular = voiced.length / active.length;
  if (onset > 350 && coda > 150 && coda < 0.75 * onset) {
    return regular >= 0.7 ? 'um' : 'throat';
  }
  if (regular < 0.8) {
    return undefined;
  }
  const first = f1(voiced);
  const second = quantile(voiced.map((t) => formants.frequency[t * 4 + 1]));
  const f0s = voiced.map((t) => pitch.f0[t]);
  const spread = quantile(f0s, 0.95) / Math.max(1, quantile(f0s, 0.05));
  if (
    first >= 350 &&
    first <= 850 &&
    second >= 1000 &&
    second <= 2000 &&
    spread <= 1.15
  ) {
    return 'filler';
  }
}

// eslint-disable-next-line complexity
export function recognizeSounds(samples, sampleRate, words, analyzed) {
  const pauses = [];
  let start = 0;
  for (const word of words) {
    if (word.start - start >= 0.2) {
      pauses.push({ start, end: word.start });
    }
    start = word.end;
  }
  if (samples.length / sampleRate - start >= 0.2) {
    pauses.push({ start, end: samples.length / sampleRate });
  }
  const result = [];
  let sharedPitch;
  let sharedFormants;
  for (const pause of pauses) {
    const signal = analyzed ? null : pauseSignal(samples, sampleRate, pause);
    const frames =
      analyzed ?? analyzePitchFrames(signal, sampleRate, { hop: 0.01 });
    const first = analyzed ? Math.ceil(pause.start / frames.hop) : 0;
    const last = analyzed
      ? Math.min(frames.count, Math.ceil(pause.end / frames.hop))
      : frames.count;
    const peak = quantile(frames.energy.subarray(first, last), 0.95);
    if (peak < -65) {
      continue;
    }
    const active = [];
    for (let t = first; t < last; t++) {
      if (frames.energy[t] > Math.max(-65, peak - 15)) {
        active.push(t);
      }
    }
    if (!active.length) {
      continue;
    }
    const pitch = analyzed
      ? (sharedPitch ??= trackPitchFrames(frames, { minF0: 35 }))
      : trackPitchFrames(frames, { minF0: 35 });
    // Resonant breath noise can produce a weak autocorrelation candidate.
    const voiced = active.filter(
      (t) => pitch.f0[t] > 0 && pitch.strength[t] >= 0.9
    );
    const duration = (active.at(-1) - active[0] + 1) * frames.hop;
    const inhale = sighStart(frames, pitch, active, first, peak);
    let sound = inhale === null ? undefined : 'sigh';
    let confidence = 0.7;
    if (!sound && voiced.length / active.length < 0.05) {
      sound = noiseSound(active, frames, duration, pitch, { first, last });
    }
    const bursts = voiced.filter((t, i) => !i || t - voiced[i - 1] > 2);
    if (bursts.length >= 3 && !sound) {
      const hz =
        (bursts.length - 1) / ((bursts.at(-1) - bursts[0]) * frames.hop);
      if (hz >= 4 && hz <= 6) {
        sound = 'laugh';
      }
    }
    if (!sound && duration > 0.2 && voiced.length / active.length > 0.1) {
      const formants = analyzed
        ? (sharedFormants ??= trackFormants(frames, { pitch }))
        : trackFormants(analyzePause(signal, sampleRate), { pitch });
      sound = voicedSound(active, voiced, pitch, formants);
      confidence = 0.6;
    }
    if (sound) {
      result.push({
        start:
          (analyzed ? 0 : pause.start) + (inhale ?? active[0]) * frames.hop,
        end: Math.min(
          pause.end,
          (analyzed ? 0 : pause.start) + (active.at(-1) + 1) * frames.hop
        ),
        sound,
        notation: `⸨${sound}⸩`,
        confidence,
      });
    }
  }
  return result;
}

function pauseSignal(samples, sampleRate, pause) {
  return samples.subarray(
    Math.round(pause.start * sampleRate),
    Math.round(pause.end * sampleRate)
  );
}

function analyzePause(signal, sampleRate) {
  return analyzeFrames(signal, sampleRate, {
    hop: 0.01,
    maxSeconds: signal.length / sampleRate + 0.1,
  });
}
