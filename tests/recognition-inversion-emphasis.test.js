/** Compare a steady seed with itself under different spectral tilts. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import { renderPlan } from '../src/acoustics/voice.js';
import { DEFAULT_HEAD } from '../src/head-config.js';
import { buildCodebook } from '../src/recognition/codebook.js';
import {
  CODEBOOK_CHANNELS,
  steadyPlan,
} from '../src/recognition/codebook-features.js';
import { analyzeFrames } from '../src/recognition/frontend.js';
import { createSeedMatcher } from '../src/recognition/inversion-templates.js';

it('matches pre-emphasis when reusing a rendered seed bank', () => {
  const book = buildCodebook(DEFAULT_HEAD, { size: 2 });
  const state = {};
  CODEBOOK_CHANNELS.forEach(({ name, min, max }, c) => {
    state[name] = min + (book.articulation[c] / 255) * (max - min);
  });
  const plan = steadyPlan(state, 0.06);
  plan.head = DEFAULT_HEAD;
  plan.channels.f0.fill(DEFAULT_HEAD.pitch);
  delete plan.channels.jaw;
  delete plan.channels.lipProtrusion;
  const samples = renderPlan(plan, {
    engine: 'js',
    solver: 'waveguide',
    sampleRate: 16000,
    seed: 1,
  });
  const target = { index: new Int32Array(2), cost: new Float64Array(2) };
  for (const preEmphasis of [0.97, 0, 0.97]) {
    const frames = analyzeFrames(samples, 16000, { preEmphasis });
    const match = createSeedMatcher(book, DEFAULT_HEAD, frames);
    match(7, target);
    assert.equal(target.index[0], 0);
    assert.equal(target.cost[0], 0);
  }
});
