/** Distinct readings after whispered voicing decisions. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import { resultOf } from '../src/recognition/decode-pipeline.js';
import { decodeSearch } from '../src/recognition/decode-search.js';

it('keeps the cheapest timed reading when whisper cues collapse two phone strings', () => {
  const symbols = ['p', 'b', 'm', 'a'];
  const templates = symbols.map((ipa) => ({
    ipa,
    kind: ipa === 'a' ? 'vowel' : 'consonant',
  }));
  const language = {
    language: 'en',
    symbols,
    costs: new Float64Array(20),
    long: new Set(),
  };
  const settings = {
    language,
    beam: 4,
    nbest: 3,
    lattice: true,
    weights: { duration: 0, class: 0, phonotactic: 0 },
  };
  const span = (to, costs) => ({
    to,
    terms: Float64Array.from(costs.flatMap((cost) => [cost, 0, 0])),
  });
  const prepared = {
    times: Float64Array.of(0, 0.1, 0.2),
    spans: [[span(1, [0, 1, 2, 10])], [span(2, [10, 10, 10, 0])], []],
  };
  const search = decodeSearch(prepared, language, settings);
  const frames = {
    samples: new Float32Array(1600).fill(0.1),
    rate: 8000,
    startTime: 0,
  };
  const read = (whisperSpans) =>
    resultOf({ frames, whisperSpans }, settings, prepared, templates, search);
  const modal = read([]);
  assert.deepEqual(
    modal.nbest.map(({ ipa }) => ipa),
    ['pa', 'ba', 'ma']
  );

  // Both stop paths have exactly the same duration and level relative to
  // the following vowel. The cue classifier resolves them identically.
  const whispered = read([{ start: 0, end: 0.2, confidence: 1 }]);
  assert.deepEqual(
    whispered.nbest.map(({ cost }) => cost),
    [0, 2]
  );
  assert.equal(new Set(whispered.nbest.map(({ ipa }) => ipa)).size, 2);
  assert.equal(whispered.ipa, whispered.nbest[0].ipa);
  assert.equal(whispered.segments[0].end, 0.1);
  assert.equal(whispered.nbest[0].confidence, 1 / (1 + Math.exp(-2)));
  assert.deepEqual(whispered.lattice, modal.lattice);
});
