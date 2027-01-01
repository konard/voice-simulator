// Estimate only the difference in arrival times of one isolated clap. The
// rendered PCM clock already includes the browser's resampling and buffering.
function transient(pcm, rate, gaps) {
  const ms = Math.round(rate / 1000);
  if (!pcm || pcm.length < 20 * ms) {
    return { reason: 'missing' };
  }
  // First differences remove DC bias and emphasize the initial attack.
  let peak = 0;
  let frame = 0;
  let energy = 0;
  for (let i = 1; i < pcm.length; i++) {
    const slope = Math.abs(pcm[i] - pcm[i - 1]);
    energy += slope * slope;
    if (slope > peak) {
      peak = slope;
      frame = i;
    }
  }
  if (
    !Number.isFinite(energy) ||
    peak < 0.01 ||
    peak ** 2 * pcm.length < 64 * energy
  ) {
    return { reason: 'weak' };
  }
  const start = frame - 6 * ms;
  const end = frame + 6 * ms;
  if (start < 1 || end > pcm.length) {
    return { reason: 'missing' };
  }
  if (gaps.some(([a, b]) => a < end && b > start - 1)) {
    return { reason: 'gap' };
  }
  for (let i = 1; i < pcm.length; i++) {
    if (
      Math.abs(i - frame) > 6 * ms &&
      Math.abs(pcm[i] - pcm[i - 1]) >= peak * 0.7
    ) {
      return { reason: 'ambiguous' };
    }
  }
  const attack = new Float32Array(end - start);
  for (let i = start; i < end; i++) {
    attack[i - start] = pcm[i] - pcm[i - 1];
  }
  return { frame, attack };
}

// Search near the two attacks, not over the entire take. Match either
// polarity and normalize for gain using the overlapping signal energies.
function compare(reference, candidate, rate) {
  const radius = 2 * Math.round(rate / 1000);
  const scores = [];
  let best = 0;
  let shift = 0;
  for (let lag = -radius; lag <= radius; lag++) {
    let dot = 0;
    let a2 = 0;
    let b2 = 0;
    for (let i = radius; i < reference.attack.length - radius; i++) {
      const a = reference.attack[i];
      const b = candidate.attack[i + lag];
      dot += a * b;
      a2 += a * a;
      b2 += b * b;
    }
    const score = Math.abs(dot) / Math.sqrt(a2 * b2) || 0;
    scores.push(score);
    if (score > best) {
      best = score;
      shift = lag;
    }
  }
  if (best < 0.65) {
    return { reason: 'mismatch' };
  }
  const rival = scores.some(
    (score, i) => Math.abs(i - radius - shift) > 1 && score >= best * 0.9
  );
  if (rival || Math.abs(shift) === radius) {
    return { reason: 'ambiguous' };
  }
  const delayFrames = candidate.frame - reference.frame + shift;
  const delayMs = (delayFrames * 1000) / rate;
  if (Math.abs(delayMs) > 250) {
    return { reason: 'out-of-range' };
  }
  return { delayFrames, delayMs, correlation: best };
}

/**
 * Compare the separate channels returned by calibrationRecorder. A positive
 * delay means the clap arrived later than on the reference. No PCM is edited.
 */
export function measureClapOffsets({ files, metadata }) {
  const { sampleRate, devices } = metadata;
  const gaps = new Map(
    devices.flatMap(({ tracks }) =>
      tracks.map((track) => [track.filename, track.gaps])
    )
  );
  let reference = null;
  let anchor;
  const channels = files.map(({ filename, pcm }) => {
    const signal = transient(pcm(), sampleRate, gaps.get(filename) ?? []);
    if (signal.reason) {
      return { filename, reason: signal.reason };
    }
    if (!anchor) {
      anchor = signal;
      reference = filename;
      return { filename, reason: 'reference' };
    }
    return { filename, ...compare(anchor, signal, sampleRate) };
  });
  return { reference, channels };
}
