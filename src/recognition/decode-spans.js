/** Candidate boundaries and acoustic costs independent of beam search. Unlicense. */
import { CODEBOOK_CHANNELS } from './codebook.js';
import {
  TEMPLATE_CHANNELS,
  TEMPLATE_FLOORS,
  TEMPLATE_POINTS,
} from './decode-model.js';
import { BROAD_CLASSES } from './landmarks.js';
import { whisperAt } from './whisper.js';

const EPSILON = 1e-9;
const MIN_SEPARATION = 0.015;
const MIN_PHONE_DURATION = 0.02;
const MAX_PHONE_DURATION = 0.4;

function findGaps(frames, first, last, startTime, end) {
  const gaps = [];
  for (let i = first; i < last; i++) {
    if (frames.speech[i]) {
      continue;
    }
    const from = i;
    while (i + 1 < last && !frames.speech[i + 1]) {
      i++;
    }
    const start = Math.max(startTime, frames.startTime + from * frames.hop);
    const stop = i + 1 === last ? end : frames.startTime + (i + 1) * frames.hop;
    const pause = stop - start >= 0.15 - EPSILON;
    const previous = gaps.at(-1);
    // An isolated speech flag shorter than any legal phone would sever
    // every decoding across the two mandatory pauses.
    if (
      pause &&
      previous?.pause &&
      start - previous.end < MIN_PHONE_DURATION - EPSILON
    ) {
      previous.end = stop;
    } else {
      gaps.push({ start, end: stop, pause });
    }
  }
  return gaps;
}

function speedPeaks(frames, track, first, last, add) {
  const n = last - first;
  const speed = new Float64Array(n);
  for (const { name, min, max } of CODEBOOK_CHANNELS) {
    const channel = track.channels[name];
    for (let i = 2; i + 2 < n; i++) {
      speed[i] +=
        ((channel[first + i + 2] - channel[first + i - 2]) / (max - min)) ** 2;
    }
  }
  for (let i = 2; i + 2 < n; i++) {
    if (
      speed[i] > 0.15 ** 2 &&
      speed[i] > speed[i - 1] &&
      speed[i] >= speed[i + 1]
    ) {
      add(frames.startTime + (first + i) * frames.hop, 0);
    }
  }
}

function consolidate(candidates) {
  candidates.sort((a, b) => a.time - b.time || b.priority - a.priority);
  const kept = [];
  for (const candidate of candidates) {
    const previous = kept.at(-1);
    if (
      !previous ||
      candidate.time - previous.time >= MIN_SEPARATION - EPSILON
    ) {
      kept.push(candidate);
    } else if (candidate.priority > previous.priority) {
      kept[kept.length - 1] = candidate;
    } else if (
      candidate.priority === 4 &&
      previous.priority === 4 &&
      candidate.time - previous.time > EPSILON
    ) {
      // Never move the endpoints of pauses or of the requested interval.
      kept.push(candidate);
    }
  }
  return kept.map(({ time }) => time);
}

// A landmark can survive the 15 ms merge yet fall short of a 20 ms
// phone. Allow the search to skip such a neighbor on either side of a
// long span without exceeding the 400 ms maximum.
function shortNeighbor(duration) {
  return duration < MIN_PHONE_DURATION - EPSILON ? duration : 0;
}

function fillLongSpans(candidates, pauses) {
  const times = [];
  for (let i = 0; i < candidates.length; i++) {
    const time = candidates[i];
    const previous = candidates[i - 1] ?? time;
    const duration = time - previous;
    const extent =
      duration +
      shortNeighbor(previous - (candidates[i - 2] ?? previous)) +
      shortNeighbor((candidates[i + 1] ?? time) - time);
    if (
      extent > MAX_PHONE_DURATION + EPSILON &&
      !pauses.some(({ start }) => start === previous)
    ) {
      const parts = Math.max(2, Math.ceil(duration / MAX_PHONE_DURATION));
      for (let part = 1; part < parts; part++) {
        times.push(previous + (part * duration) / parts);
      }
    }
    times.push(time);
  }
  return Float64Array.from(times);
}

function speechTimes(candidates, pauses) {
  const edges = consolidate(candidates).filter(
    (time) => !pauses.some((gap) => gap.start < time && time < gap.end)
  );
  return fillLongSpans(edges, pauses);
}

// Speech bounds, event candidates and their priority merging share one time grid.
// eslint-disable-next-line complexity
export function decodeBoundaries(
  frames,
  landmarks,
  track,
  { from, to, open = false, locked = false },
  whisperSpans = []
) {
  const first = Math.max(
    0,
    Math.floor((from - frames.startTime) / frames.hop + EPSILON)
  );
  const last = Math.min(
    track.frameCount,
    Math.ceil((to - frames.startTime) / frames.hop - EPSILON)
  );
  if (first >= last || !frames.speech.subarray(first, last).some(Boolean)) {
    if (locked && to - from >= 0.15 - EPSILON) {
      return {
        times: Float64Array.of(from, to),
        pauses: [{ start: from, end: to }],
      };
    }
    return { times: new Float64Array(), pauses: [] };
  }
  const gaps = findGaps(frames, first, last, from, to);
  const leading = gaps[0];
  const trailing = gaps.at(-1);
  const start =
    !locked && leading?.start <= from && !leading.pause ? leading.end : from;
  const end =
    !open && trailing?.end === to && !trailing.pause ? trailing.start : to;
  const pauses = gaps.filter((gap) => gap.pause);
  const candidates = [];
  const add = (time, priority) => {
    if (time >= start && time <= end) {
      candidates.push({ time, priority });
    }
  };
  add(start, 4);
  add(end, 4);
  for (const gap of gaps) {
    add(gap.start, gap.pause ? 4 : 3);
    add(gap.end, gap.pause ? 4 : 3);
  }
  for (const { time } of landmarks.landmarks) {
    add(time, 2);
  }
  const classes = landmarks.classes;
  for (let i = first + 1; i < last; i++) {
    if (classes[i] !== classes[i - 1]) {
      add(frames.startTime + i * frames.hop, 1);
    }
  }
  // In whisper, movement in the inferred tract can be caused by noise.
  // Use the spectral landmarks and the finer whisper grid there.
  speedPeaks(frames, track, first, last, (time, priority) => {
    if (!whisperAt(whisperSpans, time)) {
      add(time, priority);
    }
  });
  return { times: speechTimes(candidates, pauses), pauses };
}

function classCounts(frames, landmarks, start, end, counts) {
  counts.fill(0);
  const from = Math.max(
    0,
    Math.ceil((start - frames.startTime) / frames.hop - EPSILON)
  );
  const to = Math.min(
    landmarks.count,
    Math.ceil((end - frames.startTime) / frames.hop - EPSILON)
  );
  for (let frame = from; frame < to; frame++) {
    counts[landmarks.classes[frame]]++;
  }
  return Math.max(1, to - from);
}

function sample(
  track,
  { channels, variance },
  start,
  duration,
  means,
  precision
) {
  const width = TEMPLATE_CHANNELS.length;
  TEMPLATE_POINTS.forEach((relative, point) => {
    const index = Math.max(
      0,
      Math.min(
        track.frameCount - 1,
        (start + relative * duration - track.startTime) * track.frameRate
      )
    );
    const lo = Math.floor(index);
    const hi = Math.min(lo + 1, track.frameCount - 1);
    const ratio = index - lo;
    const remaining = 1 - ratio;
    for (let col = 0; col < width; col++) {
      const data = channels[col];
      const spread = variance[col];
      const cell = point * width + col;
      means[cell] = remaining * data[lo] + ratio * data[hi];
      const v =
        ratio === 0 ? spread[lo] : remaining * spread[lo] + ratio * spread[hi];
      precision[cell] = 1 / (v + TEMPLATE_FLOORS[col]);
    }
  });
}

/** A phrase revisits its pending spans on each chunk. Reuse their term rows. */
export function createSpanPool() {
  const rows = [];
  let cursor = 0;
  return {
    reset() {
      cursor = 0;
    },
    take(width) {
      let row = rows[cursor];
      if (row?.long.length !== width) {
        row = spanRow(width);
        if (cursor < 1024) {
          rows[cursor] = row;
        }
      }
      cursor++;
      return row;
    },
  };
}

function spanRow(width) {
  return { terms: new Float64Array(3 * width), long: new Uint8Array(width) };
}

export function createSpanScorer(frames, landmarks, track, pool) {
  const means = new Float64Array(
    TEMPLATE_CHANNELS.length * TEMPLATE_POINTS.length
  );
  const precision = new Float64Array(means.length);
  const counts = new Uint16Array(BROAD_CLASSES.length);
  const sampled = {
    channels: TEMPLATE_CHANNELS.map((name) => track.channels[name]),
    variance: TEMPLATE_CHANNELS.map((name) => track.variance[name]),
  };
  return (start, end, phones) => {
    const duration = end - start;
    const frameCount = classCounts(frames, landmarks, start, end, counts);
    sample(track, sampled, start, duration, means, precision);
    const row = pool?.take(phones.length) ?? spanRow(phones.length);
    const { terms, long } = row;
    phones.forEach((unit, index) => {
      let acoustic = 0;
      let mismatch = 0;
      for (let i = 0; i < unit.compared.length; i++) {
        const cell = unit.compared[i];
        acoustic += (means[cell] - unit.values[i]) ** 2 * precision[cell];
      }
      for (let i = 0; i < counts.length; i++) {
        if (!(unit.classMask & (1 << i))) {
          mismatch += counts[i];
        }
      }
      long[index] = Number(duration > 1.6 * unit.duration);
      terms[index * 3] = acoustic / unit.compared.length;
      terms[index * 3 + 1] = 2 * Math.log(duration / unit.duration) ** 2;
      terms[index * 3 + 2] = mismatch / frameCount;
    });
    return row;
  };
}

function whisperGrid(original, pauses, whisperSpans, bounds) {
  const start = original[0] ?? bounds.from;
  const end = original.at(-1) ?? bounds.to;
  const spansInBounds = whisperSpans.filter(
    ({ start, end }) => end > bounds.from && start < bounds.to
  );
  const edges = whisperEdges(spansInBounds, pauses, start, end);
  const times = whisperBoundaries(original, spansInBounds, edges, pauses);
  return { times, spansInBounds, edges };
}

function whisperEdges(spans, pauses, start, end) {
  const mandatory = [start, end, ...pauses.flatMap((p) => [p.start, p.end])];
  const candidates = [
    ...new Set(spans.flatMap((span) => [span.start, span.end])),
  ].filter((time) => time > start && time < end);
  const minimum = MIN_PHONE_DURATION - EPSILON;
  // Leave a path across short spans and gaps that cannot contain a phone.
  return candidates.filter(
    (time, i) =>
      time - (candidates[i - 1] ?? -Infinity) >= minimum &&
      (candidates[i + 1] ?? Infinity) - time >= minimum &&
      mandatory.every((edge) => Math.abs(edge - time) >= minimum)
  );
}

/** Keep the three terms separate so tuning can reuse the same observations. */
export function prepareDecode(
  frames,
  landmarks,
  track,
  templates,
  bounds,
  {
    templatesForTime = () => templates,
    whisperSpans = [],
    whisperScore = null,
    spanPool,
  } = {}
) {
  const { times: original, pauses } = decodeBoundaries(
    frames,
    landmarks,
    track,
    bounds,
    whisperSpans
  );
  const { times, spansInBounds, edges } = whisperGrid(
    original,
    pauses,
    whisperSpans,
    bounds
  );
  spanPool?.reset();
  const score = createSpanScorer(frames, landmarks, track, spanPool);
  return {
    times,
    spans: scoreBoundaries({
      times,
      pauses,
      spansInBounds,
      edges,
      templatesForTime,
      score: whisperScore
        ? (start, end, phones) =>
            whisperScore(start, end) ?? score(start, end, phones)
        : score,
    }),
  };
}

function scoreBoundaries({
  times,
  pauses,
  spansInBounds,
  edges,
  templatesForTime,
  score,
}) {
  const spans = Array.from(times, () => []);
  const nextEdge = (start) =>
    edges.find((edge) => edge > start + EPSILON) ?? Infinity;
  let gap = 0;
  for (let from = 0; from < times.length - 1; from++) {
    const start = times[from];
    const phones = templatesForTime(start);
    const whispered = spansInBounds.some(
      (span) => span.start <= start + EPSILON && start + EPSILON < span.end
    );
    const limit = whispered ? 28 : 4;
    while (gap < pauses.length && pauses[gap].end <= start + EPSILON) {
      gap++;
    }
    const pause = pauses[gap];
    if (pause && Math.abs(pause.start - start) <= EPSILON) {
      spans[from].push({ to: from + 1, pause: true });
      continue;
    }
    const end = Math.min(pause?.start ?? Infinity, nextEdge(start));
    for (let to = from + 1; to <= from + limit && to < times.length; to++) {
      const duration = times[to] - start;
      if (
        duration > MAX_PHONE_DURATION + EPSILON ||
        times[to] > end + EPSILON
      ) {
        break;
      }
      if (duration < MIN_PHONE_DURATION - EPSILON) {
        continue;
      }
      spans[from].push({ to, ...score(start, times[to], phones) });
    }
  }
  return spans;
}

function whisperBoundaries(original, spans, edges, pauses) {
  if (!spans.length || !original.length) {
    return original;
  }
  const start = original[0];
  const end = original.at(-1);
  const candidates = [...original].map((time) => ({ time, priority: 2 }));
  for (const time of [
    start,
    end,
    ...edges,
    ...pauses.flatMap((p) => [p.start, p.end]),
  ]) {
    candidates.push({ time, priority: 4 });
  }
  for (const span of spans) {
    for (
      let time = Math.max(start, span.start) + 0.02;
      time < Math.min(end, span.end);
      time += 0.02
    ) {
      if (!pauses.some((p) => p.start < time && time < p.end)) {
        candidates.push({ time, priority: 0 });
      }
    }
  }
  return speechTimes(candidates, pauses);
}
