/** Measured pitch and level on a synthesis plan's control grid. Unlicense. */
import { pitchBeforePhonation } from '../acoustics/glottis.js';
import { interpolateGaps, smoothChannel } from '../articulation/plan.js';
import { renderPlan, visitRenderedPlan } from '../acoustics/voice.js';
import { analyzePitchFrames } from '../recognition/frontend.js';
import { trackPitchFrames } from '../recognition/pitch.js';
import { sampleTrack, silenceZeroGain } from './warp.js';

export const DRAFT_RATE = 16000;

function voicedMedian(values, from, to, voiced) {
  let count = 0;
  for (let i = Math.max(0, from); i <= Math.min(values.length - 1, to); i++) {
    if (values[i] > 0) {
      voiced[count++] = values[i];
    }
  }
  if (!count) {
    return NaN;
  }
  voiced.subarray(0, count).sort();
  return (
    (voiced[Math.floor(count / 2)] + voiced[Math.floor((count - 1) / 2)]) / 2
  );
}

export function repairOctaves(values, frameRate) {
  const radius = Math.round(0.1 * frameRate);
  const voiced = new Float64Array(
    Math.min(values.length, Math.max(0, 2 * radius + 1))
  );
  return Float32Array.from(values, (value, i) => {
    if (!(value > 0)) {
      return NaN;
    }
    const median = voicedMedian(values, i - radius, i + radius, voiced);
    const distance = 12 * Math.log2(value / median);
    if (Math.abs(distance) <= 9) {
      return value;
    }
    const octave = Math.sign(distance);
    return Math.abs(distance - 12 * octave) <= 3 ? value * 2 ** -octave : NaN;
  });
}

export function pitchContour(measured, frameRate, fallback) {
  const repaired = repairOctaves(measured, frameRate);
  const voiced = new Float64Array(5);
  const filtered = Float32Array.from(repaired, (value, i) =>
    Number.isNaN(value) ? value : voicedMedian(repaired, i - 2, i + 2, voiced)
  );
  interpolateGaps(filtered, fallback);
  return smoothChannel(filtered, 0.01, frameRate);
}

// A duration clamp can insert a gap without a corresponding source pause.
// Only hold the boundary gesture where measured vibration persists. On
// replay, the loudness track already includes level matching and edits.
export function sustainGaps(plan, gain, replay = false) {
  const { frameRate, channels } = plan;
  const minimum = Math.ceil(0.1 * frameRate);
  for (const { start, end, hold } of plan.segments) {
    if (!hold) {
      continue;
    }
    const last = Math.min(Math.ceil(end * frameRate), gain.length);
    let first = Math.ceil(start * frameRate);
    for (let i = first; i <= last; i++) {
      if (i < last && gain[i] > 0.5) {
        continue;
      }
      if (i - first >= minimum) {
        channels.voicing.fill(hold.voicing, first, i);
        channels.lungPressure.fill(hold.lungPressure, first, i);
        if (!replay) {
          channels.loudness.fill(hold.loudness, first, i);
        }
      }
      first = i + 1;
    }
  }
}

// A periodic recording can contradict an unvoiced IPA decision. Restore
// some excitation only within sustained conflicts, preserving brief
// closures, silent gaps and whispered intervals elsewhere in the score.
export function applyMeasuredVoicing(plan, gain, floor = 0) {
  const { voicing, loudness, whisper } = plan.channels;
  const minimum = Math.ceil(0.1 * plan.frameRate);
  let run = 0;
  for (let i = 0; i < voicing.length; i++) {
    if (
      floor > 0 &&
      gain[i] > 0.5 &&
      voicing[i] < 0.05 &&
      loudness[i] > 0 &&
      !whisper[i]
    ) {
      run++;
      if (run === minimum) {
        for (let j = i - run + 1; j < i; j++) {
          voicing[j] = Math.max(voicing[j], floor * gain[j]);
        }
      }
    } else {
      run = 0;
    }
    voicing[i] = gain[i] * Math.max(voicing[i], run >= minimum ? floor : 0);
  }
}

// Full whispers have an unpitched source. Keep the planned noise drive
// when the pitch tracker correctly reports no vibration.
export function sourceGain(hz, fullWhisper, whisperMix) {
  return fullWhisper ? whisperMix : Number(hz > 0);
}

export function applyPitch(
  plan,
  samples,
  sampleRate,
  modes,
  matchVoicing,
  floor = 0.5
) {
  const { frameRate, frameCount, channels } = plan;
  const track = trackPitchFrames(analyzePitchFrames(samples, sampleRate));
  // Whispery voice mixes pulses with turbulence. Only a full whisper
  // lacks a pitch, and its noise still needs the planned source drive.
  const whispered = new Uint8Array(frameCount);
  for (const span of modes) {
    if (span.phonation?.whisper === 1) {
      whispered.fill(
        1,
        Math.max(0, Math.ceil(span.start * frameRate)),
        Math.max(0, Math.ceil(span.end * frameRate))
      );
    }
  }
  const measured = Float32Array.from({ length: frameCount }, (_, i) => {
    if (whispered[i]) {
      return 0;
    }
    const row = (i / frameRate - track.startTime) / track.hop;
    const left = track.f0[Math.floor(row)];
    const right = track.f0[Math.ceil(row)];
    return left > 0 && right > 0 ? sampleTrack(track.f0, row) : 0;
  });
  const filtered = pitchContour(measured, frameRate, plan.head.pitch);
  for (let i = 0; i < frameCount; i++) {
    if (!whispered[i]) {
      channels.f0[i] = pitchBeforePhonation(
        filtered[i],
        channels.creak[i],
        channels.falsetto[i]
      );
    }
  }
  // With no voiced evidence anywhere, the tracker cannot distinguish a
  // missing pitch from an inaudible source. Preserve the planned phonation.
  if (matchVoicing && measured.some((hz) => hz > 0)) {
    const gain = smoothChannel(
      Float32Array.from(measured, (hz, i) =>
        sourceGain(hz, whispered[i], channels.whisper[i])
      ),
      0.005,
      frameRate
    );
    if (floor > 0) {
      sustainGaps(plan, gain);
    }
    applyMeasuredVoicing(plan, gain, floor);
    return { rate: frameRate, values: Array.from(gain), floor };
  }
}

function createRmsTrack(rate, frameCount, frameRate) {
  const radius = rate * 0.0125;
  const values = new Float64Array(frameCount);
  let offset = 0;
  let pending = 0;
  function append(samples) {
    const through = offset + samples.length;
    for (let i = pending; i < frameCount; i++) {
      const center = (i * rate) / frameRate;
      const start = Math.max(offset, Math.round(center - radius));
      if (start >= through) {
        break;
      }
      const end = Math.round(center + radius);
      const available = Math.min(through, end);
      let sum = values[i];
      for (let j = start; j < available; j++) {
        sum += samples[j - offset] ** 2;
      }
      values[i] = sum;
      if (end <= through) {
        pending = i + 1;
      }
    }
    offset = through;
  }
  function finish() {
    let loudest = -Infinity;
    for (let i = 0; i < frameCount; i++) {
      const center = (i * rate) / frameRate;
      const start = Math.max(0, Math.round(center - radius));
      const end = Math.min(offset, Math.round(center + radius));
      const sum = values[i];
      const level = sum > 0 ? 10 * Math.log10(sum / (end - start)) : -Infinity;
      values[i] = level;
      loudest = Math.max(loudest, level);
    }
    return { values, threshold: loudest - 40 };
  }
  return { append, finish };
}

export function rmsTrack(samples, rate, frameCount, frameRate) {
  const track = createRmsTrack(rate, frameCount, frameRate);
  track.append(samples);
  return track.finish();
}

export function loudnessGain(reference, draft) {
  return Math.max(0.25, Math.min(4, 10 ** ((0.8 * (reference - draft)) / 20)));
}

export function matchLevels(loudness, reference, draft) {
  for (let i = 0; i < loudness.length; i++) {
    const from = draft.values[i];
    const to = reference.values[i];
    if (from > draft.threshold && to > reference.threshold) {
      loudness[i] *= loudnessGain(to, from);
    }
  }
}

// Gated gain matching cannot remove sound from an IPA gesture stretched
// across a recorded pause. Require sustained quiet in the 25 ms windows
// and taper inside it, leaving brief closures and the adjacent speech alone.
export function preservePauses(loudness, { values, threshold }, frameRate) {
  if (!Number.isFinite(threshold)) {
    return;
  }
  const minimum = Math.ceil(0.04 * frameRate);
  const fade = Math.ceil(0.01 * frameRate);
  // Leave a 20 dB margin below the correction gate for quiet speech.
  const silence = threshold - 20;
  let start = 0;
  for (let end = 0; end <= loudness.length; end++) {
    if (end < loudness.length && values[end] <= silence) {
      continue;
    }
    if (end - start >= minimum) {
      for (let i = start; i < end; i++) {
        const distance = Math.min(
          start === 0 ? fade : i - start + 1,
          end === loudness.length ? fade : end - i
        );
        loudness[i] *= Math.max(0, 1 - distance / fade);
      }
    }
    start = end + 1;
  }
}

function draftSettings(seed) {
  return { solver: 'waveguide', sections: 22, sampleRate: DRAFT_RATE, seed };
}

export function renderDraft(plan, seed) {
  return renderPlan(plan, draftSettings(seed));
}

export function renderedRmsTrack(plan, settings) {
  const track = createRmsTrack(
    settings.sampleRate,
    plan.frameCount,
    plan.frameRate
  );
  visitRenderedPlan(plan, settings, track.append);
  return track.finish();
}

export function matchLoudness(plan, samples, sampleRate, seed, settings) {
  const { channels, frameCount, frameRate } = plan;
  const reference = rmsTrack(samples, sampleRate, frameCount, frameRate);
  // The telephone renderer limits the bandwidth and uses a shorter
  // waveguide. Calibrate against that renderer, including its filter.
  const render =
    settings?.name === 'telephone' ? settings : draftSettings(seed);
  for (let pass = 0; pass < 2; pass++) {
    const draft = renderedRmsTrack(plan, render);
    matchLevels(channels.loudness, reference, draft);
  }
  preservePauses(channels.loudness, reference, frameRate);
  silenceZeroGain(plan);
}
