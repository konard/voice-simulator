/** Connectivity of the timed phone search. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import {
  decoderTemplates,
  TEMPLATE_CHANNELS,
} from '../src/recognition/decode-model.js';
import { decodeSearch, pathArcs } from '../src/recognition/decode-search.js';
import { prepareDecode } from '../src/recognition/decode-spans.js';
import { DECODE_WEIGHTS } from '../src/recognition/decode-weights.js';

function decode(count, marks, gaps = []) {
  const hop = 0.005;
  const speech = new Uint8Array(count).fill(1);
  for (const [first, last] of gaps) {
    speech.fill(0, first, last);
  }
  const channels = Object.fromEntries(
    TEMPLATE_CHANNELS.map((name) => [name, new Float32Array(count)])
  );
  const prepared = prepareDecode(
    { startTime: 0, hop, speech },
    {
      count,
      classes: speech,
      landmarks: marks.map((frame) => ({ time: frame * hop })),
    },
    {
      startTime: 0,
      frameRate: 1 / hop,
      frameCount: count,
      channels,
      variance: channels,
    },
    decoderTemplates({}, ['a']),
    { from: 0, to: count * hop }
  );
  for (const lattice of [true, false]) {
    const { paths } = decodeSearch(
      prepared,
      { symbols: ['a'], costs: new Float64Array(2) },
      { beam: 1, nbest: 1, weights: DECODE_WEIGHTS, lattice }
    );
    assert.equal(paths.length, 1, 'speech must reach the final boundary');
    for (const arc of pathArcs(paths[0])) {
      const duration = prepared.times[arc.to] - prepared.times[arc.from];
      if (!arc.pause) {
        assert.ok(duration >= 0.02 - 1e-9 && duration <= 0.4 + 1e-9);
      }
    }
  }
  return Array.from(prepared.times, (time) => Math.round(time * 1000));
}

it('keeps a path when an edge landmark cannot be a phone on its own', () => {
  assert.deepEqual(decode(81, [3]), [0, 15, 210, 405]);
  assert.deepEqual(decode(81, [78]), [0, 195, 390, 405]);
  assert.deepEqual(decode(81, [3, 78]), [0, 15, 203, 390, 405]);
  assert.deepEqual(decode(80, [3]), [0, 15, 400]);
  assert.deepEqual(decode(81, [4]), [0, 20, 405]);
});

it('keeps speech around two pauses separated by a sub-phone blip', () => {
  assert.deepEqual(
    decode(
      122,
      [],
      [
        [20, 60],
        [62, 102],
      ]
    ),
    [0, 100, 510, 610]
  );
  assert.deepEqual(
    decode(
      124,
      [],
      [
        [20, 60],
        [64, 104],
      ]
    ),
    [0, 100, 300, 320, 520, 620]
  );
});
