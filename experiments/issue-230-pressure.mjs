// Run only the onset of one vowel, with one scalar Rust/Wasm engine.
import { performance } from 'node:perf_hooks';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { encodeWav } from '../src/audio/wav.js';
import { rendererModel } from '../src/engine/rust-renderer.js';
import { createEngine } from '../src/engine/index.js';
import { prepareUtterance } from '../src/synthesize.js';
import { loadVoice } from '../src/voice-file.js';
import { relativeError } from './issue-230-levels.mjs';
const engine = await createEngine({ engine: 'rust', threads: 1, simd: false });
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const sampleRate = 16000;
let baseline;
const dense = process.argv.includes('--dense');
const probes = dense
  ? [
      [1, 1],
      [0.4, 5],
      [0.19, 5],
    ]
  : [
      [0.5, 1],
      [0.5, 5],
      [0.5, 10],
    ];
for (const [dx, openingDetail] of probes) {
  const { plan, renderOptions } = prepareUtterance('a', {
    ipa: true,
    head,
    openingDetail,
    tier: 'studio',
    dx,
    sampleRate,
  });
  const start = performance.now();
  const model = rendererModel(head, renderOptions);
  const renderer = engine.createRenderer(plan, {
    ...renderOptions,
    model,
    startTime: 0,
  });
  try {
    const samples = new Float32Array(Math.min(renderer.totalSamples, 1600));
    renderer.render(samples);
    const ms = performance.now() - start;
    if (renderer.engine !== 'rust' || engine.fallbacks) {
      throw new Error('Missing Wasm solver');
    }
    if (
      !samples.every(Number.isFinite) ||
      !samples.some((x) => Math.abs(x) > 1e-6)
    ) {
      throw new Error('Silent probe');
    }
    const audio = { samples, sampleRate };
    if (dense) {
      mkdirSync('experiments/out/230', { recursive: true });
      writeFileSync(
        `experiments/out/230/vowel-${dx}.wav`,
        encodeWav(samples, sampleRate)
      );
    }
    baseline ??= audio;
    console.log(
      JSON.stringify({
        engine: renderer.engine,
        dx,
        cells: model.cells.length,
        links: model.links.a.length,
        peakMiB: process.resourceUsage().maxRSS / 1024,
        openingDetail,
        sampleRate,
        frames: samples.length,
        ms,
        relativeError: relativeError(baseline, audio),
      })
    );
  } finally {
    renderer.free();
  }
}
