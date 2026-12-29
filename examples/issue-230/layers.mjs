// Separate air supply, fold excitation and the acoustic environment.
// These are design controls for a reader, not measured anatomy.
import { groupPhones, warpPlan } from '../../src/session/warp.js';
import { Room } from '../../src/acoustics/room.js';
import { visitPitch } from './phrasing.mjs';

// Reproduce with experiments/issue-230-timing.mjs.
const lengthScale = new Map(
  Object.entries({
    fricative: 1.04,
    weak: 0.98,
    plosive: 1.04,
    strong: 0.93,
    nasal: 0.96,
    'lateral-approximant': 1.01,
    approximant: 0.95,
    tap: 0.95,
  })
);

export function timingClass(token) {
  return token.kind === 'vowel'
    ? token.stress
      ? 'strong'
      : 'weak'
    : token.phoneme.manner;
}
export function retime(plan) {
  let shift = 0;
  const spans = groupPhones(plan.segments).map(({ token, start, end }) => {
    const onset = start + shift;
    shift += (end - start) * ((lengthScale.get(timingClass(token)) ?? 1) - 1);
    return { start: onset, end: end + shift };
  });
  return warpPlan(plan, spans, {
    duration: plan.duration + shift,
    byIndex: true,
  });
}

// Subglottal pressure follows an expiratory envelope and an effort pulse
// around each stressed nucleus. Match the existing pressure-to-amplitude
// law of the planner. A pause with zero pressure stays silent.
export function drive(plan) {
  const { frameRate, channels } = plan;
  const pulses = new Float64Array(channels.f0.length);
  for (const { start, end, token } of groupPhones(plan.segments)) {
    if (token.kind !== 'vowel' || !token.stress) {
      continue;
    }
    const centre = (start + end) / 2;
    const width = Math.max(0.06, (end - start) * 0.65);
    const first = Math.max(0, Math.floor((centre - 3 * width) * frameRate));
    const last = Math.min(
      pulses.length,
      Math.ceil((centre + 3 * width) * frameRate)
    );
    for (let i = first; i < last; i++) {
      const u = (i / frameRate - centre) / width;
      pulses[i] = Math.max(pulses[i], Math.exp(-0.5 * u * u));
    }
  }
  visitPitch(plan, (i, rise, progress) => {
    const db = 1.5 * rise - 3 * progress + 2 * pulses[i];
    channels.lungPressure[i] *= 2 ** (db / 9);
    channels.loudness[i] *= 2 ** (db / 6);
    channels.breath[i] += 0.12 * progress ** 3 * channels.voicing[i];
    channels.tension[i] += 0.04 * pulses[i] - 0.1 * progress ** 3;
  });
}

export function inStudio({ samples, sampleRate }, distance) {
  const room = new Room('studio', { sampleRate, distance });
  const rendered = new Float32Array(
    samples.length + Math.round(room.tail * sampleRate)
  );
  let peak = 1;
  for (let i = 0; i < rendered.length; i++) {
    rendered[i] = room.process(samples[i] ?? 0);
    peak = Math.max(peak, Math.abs(rendered[i]));
  }
  if (peak > 1) {
    for (let i = 0; i < rendered.length; i++) {
      rendered[i] /= peak;
    }
  }
  return { sampleRate, samples: rendered };
}
