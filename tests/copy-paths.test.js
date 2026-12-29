// Keep recorded controls out of the excitation. These are same-take
// reconstruction tests, separate from the text-only reader comparisons.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'test-anywhere';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { applyPaths, fitPaths, gatePauses } from '../src/session/copy-paths.js';
import { reduceBackground } from '../src/session/copy-spectrum.js';
import { transcriptSpans } from '../src/session/copy-transcript.js';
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
  assert.deepEqual(result.metrics.warnings, []);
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

it('uses the final knot at a rounded endpoint and rejects truncated responses', () => {
  const samples = new Float32Array(153).fill(0.1);
  const dry = { samples, sampleRate: 16000 };
  const paths = fitPaths(dry, dry);
  // Replaying at another rate can round the length up by one sample.
  // All three rows cancel the direct pressure, including sample 152.
  paths.gains.pop();
  for (const row of paths.gains) {
    row.fill(0);
    row[37] = -4096;
  }
  assert.ok(applyPaths(samples, 16000, paths).every((x) => x === 0));
  paths.gains.pop();
  assert.throws(() => applyPaths(samples, 16000, paths), /score paths/);
});

it('uses a noise-only prefix to suppress added wind under speech on both takes', () => {
  for (const id of ['LJ001-0004', 'LJ001-0007']) {
    const original = read(`${id}-book-0.19-reference`);
    const wind = read(`${id}-wind`);
    const trace = [];
    const result = copyRecording(wind.samples, wind.sampleRate, {
      transcript: 'book',
      languages: ['en'],
      engine: 'js',
      tier: 'wideband',
      voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
      matchPaths: true,
      noisePrefixMs: 400,
      trace: (event) => trace.push(event.stage),
    });
    const speech = (audio) => ({
      samples: audio.samples.slice(6400),
      sampleRate: 16000,
    });
    assert.deepEqual(trace, ['copy-background', 'copy-paths']);
    assert.ok(relativeError(original, speech(wind)) > 0.05);
    assert.ok(relativeError(original, speech(roundTrip(result))) < 0.05);
    assert.ok(relativeError(original, speech(read(`${id}-reduced`))) < 0.05);
  }
});
it('retains the vowel under stronger wind on both readings of book', () => {
  for (const id of ['LJ001-0004', 'LJ001-0007']) {
    const original = read(`${id}-book-0.19-reference`);
    const { samples, sampleRate } = read(`${id}-wind`);
    // Increase only the wind in the 20 dB fixture by 10 dB.
    const prefix = (sampleRate * 400) / 1000;
    const mixture = samples.map((value, i) => {
      const word = original.samples[i - prefix] ?? 0;
      return word + Math.sqrt(10) * (value - word);
    });
    const speech = reduceBackground(mixture, sampleRate, 400).slice(prefix);
    const error = relativeError(original, { samples: speech, sampleRate });
    assert.ok(error < 0.05, `${id} relative error ${error}`);
  }
});

it('keeps speech after a minimum silent prefix at different sample rates', () => {
  for (const rate of [8000, 11025, 16000, 44100]) {
    const samples = new Float32Array(Math.ceil(rate * 0.12));
    samples.fill(0.2, Math.ceil(rate * 0.09));
    const output = reduceBackground(samples, rate, 64);
    assert.ok(output.every((x, i) => Math.abs(x - samples[i]) < 1e-6));
  }
});

it('keeps a release at the noise boundary out of the noise estimate', () => {
  for (const rate of [16000, 22050, 44100, 48000, 96000]) {
    const edge = Math.ceil(rate * 0.064);
    const samples = new Float32Array(Math.ceil(rate * 0.22));
    for (let i = edge; i < samples.length; i++) {
      samples[i] = 1e-5 * Math.sin((2 * Math.PI * 710 * i) / rate);
    }
    // Evaluate well beyond the overlapping windows around the release.
    // The same quiet tail should receive the same gain with either onset.
    const tail = Math.ceil(rate * 0.16);
    for (const floor of [0, 1e-7]) {
      samples.fill(floor, 0, edge);
      samples[edge] = 0;
      const quiet = reduceBackground(samples, rate, 64);
      samples[edge] = 0.75;
      const loud = reduceBackground(samples, rate, 64);
      assert.ok(
        quiet
          .subarray(tail)
          .every((v, i) => Math.abs(v - loud[tail + i]) < 1e-10),
        `${rate} Hz, prefix level ${floor}`
      );
    }
  }
});

it('rejects invalid noise-only intervals before fitting a voice', () => {
  const samples = new Float32Array(800);
  for (const noisePrefixMs of [NaN, 0, 63, 100, Infinity]) {
    assert.throws(
      () => copyRecording(samples, 8000, { noisePrefixMs }),
      /Noise prefix/
    );
  }
});

it('reserves space for stop releases and retains warnings for infeasible timing', () => {
  const groups = [
    { start: 0, end: 0.05, parts: [{ kind: 'release', duration: 0.02 }] },
    { start: 0.05, end: 0.1, parts: [{ kind: 'release', duration: 0.025 }] },
  ];
  const align = (t) => (t === 0 ? 0 : 0.4);
  const [first, second] = transcriptSpans(groups, align, 0.4);
  assert.ok(first.start > 0.2);
  assert.ok(first.end - first.start <= 0.15);
  assert.ok(second.start >= first.end);
  assert.ok(second.end - second.start > 0.025);
  assert.ok(second.end <= 0.4);
  const compressed = (t) => t * 0.1;
  assert.deepEqual(
    transcriptSpans(groups, compressed, 0.01),
    groups.map(({ start, end }) => ({
      start: compressed(start),
      end: compressed(end),
    }))
  );
});
