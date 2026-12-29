// Fit the four reader controls on the initial six LJ clips. A clip has
// the same weight regardless of its duration. Only voiced frames in the
// speaker's range contribute to the loss.
import { readFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { pitchTrack } from '../src/metrics/pitch.js';
import { loadVoice } from '../src/voice-file.js';
import { useTranscript } from '../src/session/copy-transcript.js';
import { visitPitch } from '../examples/issue-230/phrasing.mjs';
import { sourceSettings } from '../examples/issue-230/resonances.mjs';
const data = 'dev/log/issues/230/pulls/231/data';
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const rows = [...read('speech'), ...read('bookbot')];
function observe({ id, text }) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${data}/${id}.wav`));
  const track = pitchTrack(samples, sampleRate);
  const { transcriptPlan: plan } = useTranscript(samples, sampleRate, {
    transcript: text,
    languages: ['en'],
    voice: { ...head, ...sourceSettings },
  });
  const basis = [];
  visitPitch(plan, (j, rise, progress, tune) => {
    basis[j] = [1, rise, -progress, tune];
  });
  const values = [];
  for (const [i, hz] of track.entries()) {
    const j = Math.round((0.02 + i * 0.01) * plan.frameRate);
    if (hz < 100 || hz > 400 || !basis[j]) {
      continue;
    }
    values.push({ x: basis[j], y: 12 * Math.log2(hz / head.pitch) });
  }
  return values;
}
// Coordinate descent on the weighted sum of squared semitone errors.
function solve(clips) {
  const params = [0, 0, 0, 1];
  const limits = [
    [-3, 3],
    [0, 8],
    [0, 6],
    [0.33, 1.25],
  ];
  for (let pass = 0; pass < 64; pass++) {
    for (const [i, [lo, hi]] of limits.entries()) {
      let numerator = 0,
        denominator = 0;
      for (const clip of clips) {
        for (const { x, y } of clip) {
          const residual = y - params.reduce((s, p, k) => s + p * x[k], 0);
          numerator += (x[i] * residual) / clip.length;
          denominator += (x[i] * x[i]) / clip.length;
        }
      }
      params[i] = Math.max(
        lo,
        Math.min(hi, params[i] + numerator / denominator)
      );
    }
  }
  const [shift, onset, fall, accent] = params.map(
    (p) => Math.round(p * 100) / 100
  );
  return {
    base: Math.round(head.pitch * 2 ** (shift / 12)),
    onset,
    fall,
    accent,
  };
}
const clips = rows.map(observe);
console.log(
  JSON.stringify({
    inputs: rows.map(({ id }, i) => [id, clips[i].length]),
    fit: solve(clips),
  })
);
