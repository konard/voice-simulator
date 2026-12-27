/** Check what an audio-only decoder can distinguish. Unlicense. */
import assert from 'node:assert/strict';
import { synthesize } from '../src/synthesize.js';
import { recognize } from '../src/recognition/recognizer.js';
import { ipaToText } from '../src/recognition/ipa-to-text.js';

for (const [lang, left, right] of [
  ['en', 'I see the sun.', 'I see the son.'],
  ['fr', 'Mon ami.', 'Mon amie.'],
  ['fr', 'Deux amis.', 'Deux amies.'],
  ['en', 'There.', 'Their.'],
]) {
  const options = { lang, tier: 'telephone', seed: 1, engine: 'js' };
  const a = synthesize(left, options);
  const b = synthesize(right, options);
  assert.notEqual(left, right);
  assert.equal(a.ipa, b.ipa);
  assert.equal(a.sampleRate, b.sampleRate);
  assert.equal(a.samples.length, b.samples.length);
  assert.ok(
    a.samples.length > 0 && a.samples.every((s, i) => s === b.samples[i])
  );
  const { text } = recognize(a.samples, a.sampleRate, {
    languages: [lang],
    modes: false,
    engine: 'js',
  });
  const result = ipaToText(a.ipa, { language: lang, nbest: 4 });
  console.log(
    JSON.stringify({
      left,
      right,
      ipa: a.ipa,
      samples: a.samples.length,
      sampleRate: a.sampleRate,
      heard: text,
      ranked: [result.text, ...result.alternatives.map((r) => r.text)],
    })
  );
}
