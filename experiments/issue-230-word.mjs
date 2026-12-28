// Compare two occurrences of the same word. Hold gestures fixed within
// each take. Run expensive grids separately to release Wasm memory.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { createEngine } from '../src/engine/index.js';
import { rendererModel } from '../src/engine/rust-renderer.js';
import { renderPlan } from '../src/acoustics/voice.js';
import { useTranscript } from '../src/session/copy-transcript.js';
import { applyPitch, matchLoudness } from '../src/session/copy-prosody.js';
import { fitSpectrum, applySpectrum } from '../src/session/copy-spectrum.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { relativeError } from './issue-230-levels.mjs';
import { boundaries } from './issue-230-boundaries.mjs';

const id = process.argv.includes('--second') ? 'LJ001-0007' : 'LJ001-0004';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const { start, end } = boundaries()
  [id].flat()
  .find((w) => /^book\b/i.test(w.text));
const input = decodeWav(
  readFileSync(`dev/log/issues/230/pulls/231/data/${id}.wav`)
);
const sampleRate = 16000;
const samples = resample(input.samples, input.sampleRate, sampleRate).slice(
  start * 16,
  end * 16
);
if (samples.length > 8000) {
  throw new Error('Keep this probe under half a second');
}
const reference = { samples, sampleRate };
const { transcriptPlan: plan } = useTranscript(samples, sampleRate, {
  voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
  transcript: 'book',
  languages: ['en'],
});
applyPitch(plan, samples, sampleRate, [], true);
matchLoudness(plan, samples, sampleRate, 1);
const engine = await createEngine({ engine: 'rust', threads: 1, simd: false });
const variants = process.argv.includes('--dense')
  ? [[0.19, 5]]
  : [
      [null, 1],
      [1, 1],
      [0.5, 10],
    ];
for (const [dx, openingDetail] of variants) {
  const t = performance.now();
  const options = {
    solver: dx ? 'fdtd3d' : 'waveguide',
    sampleRate,
    dx,
    openingDetail,
    seed: 1,
    engine,
  };
  const model = dx ? rendererModel(plan.head, options) : undefined;
  const signal = renderPlan(plan, { ...options, model });
  if (
    engine.fallbacks ||
    !signal.every(Number.isFinite) ||
    !signal.some((x) => Math.abs(x) > 1e-6)
  ) {
    throw new Error('Invalid Wasm signal');
  }
  const ms = performance.now() - t;
  let audio = { samples: signal, sampleRate };
  for (let pass = 0; pass < 3; pass++) {
    if (pass) {
      const spectrum = fitSpectrum(reference, audio);
      audio = {
        samples: applySpectrum(audio.samples, sampleRate, spectrum),
        sampleRate,
      };
    }
    const { lsd, mcd, f0, timing } = compareRecordings(reference, audio);
    console.log(
      JSON.stringify({
        id,
        start,
        end,
        dx,
        openingDetail,
        cells: model?.cells.length,
        pass,
        ms,
        peakMiB: process.resourceUsage().maxRSS / 1024,
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        timing: timing.rmsSeconds,
        error: relativeError(reference, audio),
      })
    );
    writeFileSync(
      `${out}/${id}-book-${dx ?? 'guide'}-${pass}.wav`,
      encodeWav(audio.samples, sampleRate)
    );
  }
}
