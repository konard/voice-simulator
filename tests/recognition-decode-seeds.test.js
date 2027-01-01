/** Exercise the decoder's acoustic model through every public path. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import {
  audioToIpa,
  createIpaDecoder,
  DEFAULT_HEAD,
  synthesize,
} from '../src/index.js';
import { audioToIpaParallel } from '../src/recognition/decode.js';

function middleCandidates(result) {
  const { frameCount, candidates } = result.tracks.articulation;
  const middle = Math.floor(frameCount / 2);
  const offset = middle * candidates.width;
  assert.equal(candidates.count[middle], 16);
  return candidates.index.slice(offset, offset + 16);
}

it('uses the requested spectral model in batch, parallel and streaming IPA', async () => {
  const { samples, sampleRate } = synthesize('aːiːuː', {
    ipa: true,
    head: DEFAULT_HEAD,
    seed: 3,
    solver: 'waveguide',
    sampleRate: 8000,
    engine: 'js',
  });
  const options = { voice: DEFAULT_HEAD, language: 'en', whisper: false };
  const rendered = { ...options, renderedSeeds: true };
  const original = audioToIpa(samples, sampleRate, options);
  const baseline = audioToIpa(samples, sampleRate, rendered);
  const reference = middleCandidates(baseline);
  const tuned = { ...options, renderedSeeds: 'tuned' };
  const weighted = audioToIpa(samples, sampleRate, tuned);
  // Only path selection changes. Keep the acoustic observations identical.
  assert.deepEqual(middleCandidates(weighted), reference);
  assert.ok(weighted.nbest[0].cost < baseline.nbest[0].cost);
  assert.notDeepEqual(middleCandidates(original), reference);
  // Whispered frames must retain their specialized table even when the
  // normal LPC batch has been skipped.
  const whisper = [{ start: 0, end: samples.length / sampleRate }];
  assert.deepEqual(
    middleCandidates(audioToIpa(samples, sampleRate, { ...options, whisper })),
    middleCandidates(audioToIpa(samples, sampleRate, { ...rendered, whisper }))
  );
  const parallel = await audioToIpaParallel(samples, sampleRate, rendered, {
    run() {
      throw new Error('Rendered lookup does not need an LPC index search');
    },
  });
  assert.deepEqual(middleCandidates(parallel), reference);
  const stream = createIpaDecoder(sampleRate, { ...rendered, maxSeconds: 1 });
  for (let start = 0; start < samples.length; start += 400) {
    stream.push(samples.subarray(start, start + 400));
  }
  stream.flush();
  assert.deepEqual(middleCandidates(stream.result()), reference);
  const paired = await audioToIpaParallel(samples, sampleRate, tuned, null);
  assert.deepEqual(paired.nbest, weighted.nbest);
  const live = createIpaDecoder(sampleRate, { ...tuned, maxSeconds: 1 });
  live.push(samples);
  live.flush();
  assert.deepEqual(middleCandidates(live.result()), reference);
  assert.ok(live.result().nbest[0].cost < stream.result().nbest[0].cost);
});
