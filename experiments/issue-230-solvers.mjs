// Keep gestures, source, seed and sample rate fixed as dimensionality changes.
// Fit the frequency response on the same recording only after measuring the draft.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { renderPlan } from '../src/acoustics/voice.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { createEngine } from '../src/engine/index.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { useTranscript } from '../src/session/copy-transcript.js';
import { applyPitch, matchLoudness } from '../src/session/copy-prosody.js';
import { fitSpectrum, applySpectrum } from '../src/session/copy-spectrum.js';
import { relativeError } from './issue-230-levels.mjs';
const output = 'experiments/out/230';
mkdirSync(output, { recursive: true });
const input = decodeWav(
  readFileSync('dev/log/issues/230/pulls/231/data/LJ037-0171.wav')
);
const { sampleRate: rate } = input;
const clip = input.samples.subarray(0, Math.floor(rate * 1.5));
const reference = { sampleRate: rate, samples: clip };
const { transcriptPlan: plan } = useTranscript(clip, rate, {
  transcript: 'The examination and test',
  languages: ['en'],
  voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
});
applyPitch(plan, clip, rate, [], true);
matchLoudness(plan, clip, rate, 1);
const engine = await createEngine({ engine: 'rust', threads: 1, simd: false });
const sampleRate = 16000;
for (const solver of ['waveguide', 'fdtd2d', 'fdtd3d']) {
  const samples = renderPlan(plan, {
    solver,
    engine,
    sampleRate,
    dx: 0.5,
    seed: 1,
  });
  if (engine.fallbacks || !samples.every(Number.isFinite)) {
    throw new Error('Invalid solver output');
  }
  const draft = { samples, sampleRate };
  const spectrum = fitSpectrum(reference, draft);
  const matched = applySpectrum(samples, sampleRate, spectrum);
  for (const [label, signal] of [
    ['draft', samples],
    ['matched', matched],
  ]) {
    const audio = { samples: signal, sampleRate };
    const { lsd, mcd, f0, timing } = compareRecordings(reference, audio);
    console.log(
      JSON.stringify({
        solver,
        label,
        lsd,
        mcd,
        f0: f0.rmseCents,
        correlation: f0.correlation,
        timing: timing.rmsSeconds,
        relativeError: relativeError(reference, audio),
      })
    );
    writeFileSync(
      `${output}/${solver}-${label}.wav`,
      encodeWav(signal, sampleRate)
    );
  }
}
