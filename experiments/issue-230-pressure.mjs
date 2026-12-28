// Run only the onset of one vowel, with one scalar Rust/Wasm engine.
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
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
for (const openingDetail of [1, 5, 10]) {
  const { plan, renderOptions } = prepareUtterance('a', {
    ipa: true,
    head,
    openingDetail,
    tier: 'studio',
    sampleRate,
  });
  const start = performance.now();
  const renderer = engine.createRenderer(plan, renderOptions);
  try {
    const samples = new Float32Array(Math.min(renderer.totalSamples, 1600));
    renderer.render(samples);
    const ms = performance.now() - start;
    if (renderer.engine !== 'rust' || engine.fallbacks) {
      throw new Error('Missing Wasm solver');
    }
    if (!samples.some((x) => Math.abs(x) > 1e-6)) {
      throw new Error('Silent probe');
    }
    const audio = { samples, sampleRate };
    baseline ??= audio;
    console.log(
      JSON.stringify({
        engine: renderer.engine,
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
