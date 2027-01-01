import {
  AUDIO_TIERS,
  DEFAULT_SOURCE,
  MAX_FOLD_TENSION,
  MIN_FOLD_TENSION,
  restArea,
  sampleState,
  estimateFormants,
  steadyFlow,
} from '../../../../src/index.js';
import { lfGeometry } from '../viewer/tract-probe.js';
import { lfParameters, lfWaveform } from '../../../../src/acoustics/glottis.js';

// Read just the trailing analysis window. recording() copies the entire
// utterance and would make the cost of each refresh grow with elapsed time.
export function audioWindow(job, time) {
  const rate = job?.sampleRate;
  const chunks = job?.chunks;
  if (!rate || !chunks?.length) {
    return null;
  }
  const end = Math.round(time * rate);
  const start = Math.max(0, end - Math.round(rate * 0.04));
  if (end <= start) {
    return null;
  }
  let low = 0;
  let high = chunks.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (chunks[mid].start < end) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const samples = new Float32Array(end - start);
  let next = end;
  while (low > 0 && next > start) {
    const chunk = chunks[--low];
    if (chunk.start + chunk.samples.length < next) {
      return null;
    }
    const from = Math.max(start, chunk.start);
    samples.set(
      chunk.samples.subarray(from - chunk.start, next - chunk.start),
      from - start
    );
    next = from;
  }
  return next === start ? samples : null;
}

export function audioReadings(job, time, voiced) {
  const samples = audioWindow(job, time);
  if (!samples) {
    return null;
  }
  let energy = 0;
  let peak = 0;
  for (const value of samples) {
    energy += value * value;
    peak = Math.max(peak, Math.abs(value));
  }
  const rms = Math.sqrt(energy / samples.length);
  const formants =
    voiced && rms > 1e-5 && samples.length >= 0.03 * job.sampleRate
      ? estimateFormants(samples, job.sampleRate, { count: 3, duration: 0.04 })
      : [];
  return { samples, rms, peak, formants };
}

// Replay uses the source stored with the take. The two-mass
// solver does not send individual displacements or flows to the UI.
export function foldDisplay(job, time, shape, head) {
  const source = job.options?.source ?? job.source ?? DEFAULT_SOURCE;
  if (source === 'folds') {
    const { adduction, foldTension } = shape.glottis;
    return {
      source,
      adduction,
      tension: Math.max(
        MIN_FOLD_TENSION,
        Math.min(MAX_FOLD_TENSION, foldTension)
      ),
      restMm2: 100 * restArea(adduction),
    };
  }
  const plan = clipAt(job, time)?.plan ?? job.plan;
  const balanced = plan.physics === 'continuous';
  return { source, balanced, ...foldCycle(shape, head, balanced) };
}

// Display one representative LF period. Integrate the LF derivative,
// remove residual end drift and normalize to the model's mean aperture.
// This is an illustration driven by the plan, not a solver probe.
export function foldCycle(shape, head, balanced = true) {
  const { glottis: g } = shape;
  const chink = head.glottalChink ?? 0;
  const { mean, constriction } = lfGeometry(shape, head);
  const voicing = Math.max(0, g.voicing) * (1 - g.closure);
  const base = Math.min(1, Math.max(0, head.tenseness + g.tension));
  const pulse = lfParameters(
    Math.max(0, base - 0.5 * g.aspiration * voicing),
    head.breathiness,
    head.breathinessRd,
    balanced
  );
  const count = 96;
  const area = new Float64Array(count + 1);
  let integral = 0;
  for (let i = 1; i <= count; i++) {
    integral += lfWaveform(pulse, (i - 0.5) / count);
    area[i] = integral;
  }
  let sum = 0;
  for (let i = 0; i <= count; i++) {
    area[i] = Math.max(0, area[i] - (integral * i) / count);
    sum += area[i];
  }
  const oscillating =
    (mean - chink / 100) *
    Math.min(1, Math.max(0, g.voicing * (1 - g.whisper)));
  const flow = new Float64Array(count + 1);
  for (let i = 0; i <= count; i++) {
    area[i] = mean + oscillating * ((area[i] * count) / (sum || 1) - 1);
    // Pa to dyn/cm² for steadyFlow. Display area in mm².
    flow[i] = steadyFlow(
      10 * Math.max(0, g.lungPressure),
      area[i],
      constriction
    ).flow;
    area[i] *= 100;
  }
  return { area, flow };
}

export function path(values, width, baseline, scale, limit = 640) {
  if (!values?.length) {
    return '';
  }
  const last = Math.min(values.length, limit) - 1;
  let d = '';
  for (let i = 0; i <= last; i++) {
    const fraction = last ? i / last : 0;
    const y =
      baseline - scale * values[Math.round(fraction * (values.length - 1))];
    d += `${i ? 'L' : 'M'}${(fraction * width).toFixed(2)},${y.toFixed(2)}`;
  }
  return d;
}

// Multi-sentence jobs store timing in the top-level plan and articulation
// in independent clips. The score and playback cursor use plan time.
export function clipAt(job, time) {
  return job.clips?.findLast((clip) => clip.at <= time) ?? job.clips?.[0];
}

export function reviewState(job, time) {
  const clip = clipAt(job, time);
  const plan = clip?.plan ?? job.plan;
  return sampleState(
    plan,
    Math.max(0, Math.min(plan.duration, time - (clip?.at ?? 0)))
  );
}

// Each clip is rounded independently to whole audio samples.
export function audioTime(job, time) {
  const clip = clipAt(job, time);
  return clip?.audioAt === undefined ? time : clip.audioAt + (time - clip.at);
}

export function reviewTier(job, time) {
  const at = audioTime(job, time);
  const event = job.levels?.findLast((entry) => entry.at <= at);
  return AUDIO_TIERS[event?.level ?? job.level];
}

export function scoreRows(plan, clips) {
  const rows = [
    'lipAmount',
    'rounding',
    'tongueAmount',
    'tongueLocation',
    'height',
    'velum',
    'voicing',
    'aspiration',
    'f0',
  ];
  let c = plan.channels;
  if (!c) {
    // Sample at display resolution to bound work for long recordings.
    c = Object.fromEntries(rows.map((name) => [name, new Float32Array(640)]));
    for (let i = 0; i < 640; i++) {
      const state = reviewState({ plan, clips }, (plan.duration * i) / 639);
      for (const name of rows) {
        c[name][i] = state[name];
      }
    }
  }
  return rows.map((id) => {
    let max = 1;
    if (id === 'f0') {
      for (const pitch of c.f0) {
        max = Math.max(max, pitch);
      }
    }
    return { id, d: path(c[id], 640, 24, 22 / max) };
  });
}
