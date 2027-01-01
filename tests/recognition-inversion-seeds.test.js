/** Same-domain seed lookup, independent of the benchmark sentence. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import {
  analyzeFrames,
  buildCodebook,
  DEFAULT_HEAD,
  invertArticulation,
  synthesize,
} from '../src/index.js';

it('keeps rendered seed rankings under constant gain and supports LPC fallback', () => {
  const rate = 11025;
  const { samples } = synthesize('ɔː', {
    ipa: true,
    head: DEFAULT_HEAD,
    sampleRate: rate,
    engine: 'js',
    solver: 'waveguide',
    seed: 92,
  });
  const frames = analyzeFrames(samples, rate);
  const codebook = buildCodebook(DEFAULT_HEAD, { size: 32 });
  const before = invertArticulation(frames, { codebook, renderedSeeds: true });
  const t = Math.floor(frames.count / 2);
  const { width, index, cost, count } = before.candidates;
  assert.equal(count[t], 16);
  const start = t * width;
  // A fixed gain adds a common value to all log bands.
  const shifted = { ...frames, mel: frames.mel.map((x) => x + 2) };
  const after = invertArticulation(shifted, { codebook, renderedSeeds: true });
  assert.deepEqual(
    after.candidates.index.slice(start, start + 16),
    index.slice(start, start + 16)
  );
  assert.ok(Math.abs(after.candidates.cost[start] - cost[start]) < 1e-4);
  const analytic = invertArticulation(frames, {
    codebook,
    renderedSeeds: false,
  });
  assert.equal(analytic.candidates.count[t], 16);
  assert.notDeepEqual(analytic.candidates.cost, cost);
});
