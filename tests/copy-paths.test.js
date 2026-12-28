// Keep recorded controls out of the excitation. These are same-take
// reconstruction tests, separate from the text-only reader comparisons.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'test-anywhere';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { applyPaths, fitPaths, gatePauses } from '../src/session/copy-paths.js';
import { copyRecording } from '../src/session/copy.js';
import { renderScore } from '../src/session/score.js';
import { relativeError } from '../experiments/issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const read = (name) => decodeWav(readFileSync(`${data}/${name}.wav`));
const roundTrip = (audio) =>
  decodeWav(encodeWav(audio.samples, audio.sampleRate));

it('fits the first 1.5 s including block boundaries and replays from the score alone', () => {
  const reference = read('known-reference');
  const events = [];
  const result = copyRecording(reference.samples, reference.sampleRate, {
    transcript: 'The examination and test',
    languages: ['en'],
    engine: 'js',
    tier: 'wideband',
    voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
    matchPaths: true,
    matchSpectrum: true,
    trace: (e) => events.push(e),
  });
  const score = JSON.parse(JSON.stringify(result.score));
  assert.ok(relativeError(reference, roundTrip(result)) < 0.05);
  assert.deepEqual(
    events.map((e) => e.stage),
    ['copy-paths']
  );
  assert.equal(score.spectrum, undefined);
  assert.deepEqual(
    renderScore(score, { engine: 'js' }).samples,
    result.samples
  );
  const dry = renderScore({ ...score, paths: undefined }, { engine: 'js' });
  assert.ok(relativeError(reference, dry) > 0.5);
  score.loudness.values.fill(0);
  for (const tier of ['wideband', 'telephone']) {
    const muted = renderScore(score, { engine: 'js', tier });
    assert.ok(muted.samples.every((x) => x === 0));
  }
});

it('reconstructs both 3D word renders at 16 kHz and depends on the dry pressure', () => {
  for (const id of ['LJ001-0004', 'LJ001-0007']) {
    const name = `${id}-book-0.19-`;
    const reference = read(`${name}reference`);
    const dry = read(`${name}0`);
    const { samples, sampleRate } = dry;
    const controls = fitPaths(reference, dry);
    const replay = (pressure) =>
      roundTrip({
        samples: applyPaths(pressure, sampleRate, controls),
        sampleRate,
      });
    assert.ok(relativeError(reference, replay(samples)) < 0.01);
    assert.ok(relativeError(reference, read(`${name}paths`)) < 0.01);
    assert.ok(
      relativeError(reference, replay(samples.slice().reverse())) > 0.5
    );
    assert.equal(
      relativeError(reference, replay(new Float32Array(samples.length))),
      1
    );
  }
});

it('attenuates quiet pauses while retaining normal speech and silence', () => {
  const signal = new Float32Array(800).fill(0.0001);
  signal.fill(0.3, 200, 600);
  const out = gatePauses(signal, 8000);
  assert.equal(out[0], 0);
  assert.equal(out[799], 0);
  assert.equal(out[200], signal[200]);
  signal.fill(0);
  assert.deepEqual(gatePauses(signal, 8000), signal);
});

it('accepts partial knots, preserves silence and rejects malformed path controls', () => {
  const samples = new Float32Array(177);
  const dry = { samples, sampleRate: 8000 };
  const paths = fitPaths({ ...dry, samples: samples.slice().fill(0.1) }, dry);
  assert.deepEqual(applyPaths(samples, 8000, paths), samples);
  assert.throws(
    () => applyPaths(samples, 8000, { ...paths, spectrum: { rate: 192000 } }),
    /analysis rate/
  );
  for (const gains of [[], Array(2), [[0], [0]]]) {
    assert.throws(
      () => applyPaths(samples, 8000, { ...paths, gains }),
      /score path/
    );
  }
  for (const invalid of [0.5, NaN, 524289, -524289, undefined]) {
    paths.gains[0][0] = invalid;
    assert.throws(() => applyPaths(samples, 8000, paths), /path gain/);
  }
});
