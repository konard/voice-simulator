import assert from 'node:assert/strict';
import {
  DEFAULT_HEAD,
  audioToIpa,
  planUtterance,
  recognize,
  synthesize,
} from '../src/index.js';
import { renderPlan, STEADY_TRACT } from '../src/acoustics/voice.js';
import { TRACT_SECTIONS } from '../src/articulation/tract-shape.js';
import {
  createTractResponse,
  RESPONSE_GRID,
  steadyPlan,
} from '../src/recognition/codebook-features.js';
import { decoderCodebook } from '../src/recognition/decode-pipeline.js';
import { codebookQueries } from '../src/recognition/codebook-jobs.js';
import { createRecognitionEngine } from '../src/recognition/engine.js';
import { analyzeFrames } from '../src/recognition/frontend.js';
import { trackFormants } from '../src/recognition/formants.js';
import { trackPitch } from '../src/recognition/pitch.js';
import { withWasmMemory } from '../src/recognition/wasm-memory.js';
import { noRust } from './helpers/rust-engine.js';
import { itUnless } from './helpers/skip.js';

const it = itUnless(noRust);
const FOX = 'The quick brown fox jumps over the lazy dog.';

it('ranks an isolated vowel with JavaScript and Rust renderers', async () => {
  const kernels = await createRecognitionEngine({ engine: 'rust' });
  const voice = { ...DEFAULT_HEAD, pitch: 173 };
  const plan = planUtterance('ɯ', { head: voice, durations: [0.33] });
  const sampleRate = 16000;
  const samples = renderPlan(plan, {
    engine: kernels.renderer,
    sampleRate,
    solver: 'waveguide',
    seed: 3,
  });
  const options = { voice, nbest: 3 };
  const js = audioToIpa(samples, sampleRate, options);
  const rust = audioToIpa(samples, sampleRate, { ...options, kernels });
  assert.equal(js.ipa, 'ɯ');
  assert.deepEqual(
    rust.nbest.map(({ ipa }) => ipa),
    js.nbest.map(({ ipa }) => ipa)
  );
  for (const [i, reading] of js.nbest.entries()) {
    assert.ok(Math.abs(reading.cost - rust.nbest[i].cost) < 1e-4);
  }
});

it('prepares the same oral response in scalar Rust and JavaScript', async () => {
  const { module } = await createRecognitionEngine({ engine: 'rust' });
  const reference = createTractResponse(RESPONSE_GRID);
  withWasmMemory(module, (allocate) => {
    const compute = createTractResponse(RESPONSE_GRID, {
      allocate,
      response: module.exports.rec_codebook_tract,
    });
    const areas = Float64Array.from({ length: TRACT_SECTIONS }, (_, i) =>
      i % 11 === 0 ? 0.02 : 1 + (i % 9) / 3
    );
    const js = new Float64Array(RESPONSE_GRID.length);
    const rust = new Float64Array(RESPONSE_GRID.length);
    for (const length of [13, 19, 13]) {
      reference(areas, length, js);
      compute(areas, length, rust);
      for (let i = 0; i < rust.length; i++) {
        assert.ok(
          Math.abs(rust[i] - js[i]) <= 1e-10,
          `bin ${i} at ${length} cm`
        );
      }
    }
  });
});

it('reuses steady nasal reference geometry without changing samples', async () => {
  const { renderer } = await createRecognitionEngine({
    engine: 'rust',
    threads: 1,
  });
  for (const engine of ['js', renderer]) {
    for (const vocalTractLength of [13, 19, 13]) {
      for (const whisper of [0, 1]) {
        const plan = steadyPlan({ height: 0.8, velum: 1, whisper });
        const options = {
          engine,
          head: { vocalTractLength },
          sampleRate: 16000,
        };
        const cached = renderPlan(plan, options);
        delete plan[STEADY_TRACT];
        assert.deepEqual(cached, renderPlan(plan, options));
      }
    }
  }
});

function frameColumns(frames) {
  const columns = [];
  for (const name of [
    'energy',
    'noise',
    'speech',
    'periodicity',
    'zcr',
    'gravity',
    'tilt',
    'gain',
    'band',
    'mel',
    'cepstrum',
    'lpc',
    'reflection',
  ]) {
    const data = frames[name];
    const width = data.length / frames.capacity;
    for (let c = 0; c < width; c++) {
      columns.push([
        name,
        Array.from({ length: frames.count }, (_, t) => data[t * width + c]),
      ]);
    }
  }
  return columns;
}

function framesMatch(js, rust) {
  assert.equal(rust.count, js.count);
  assert.equal(rust.rate, js.rate);
  const actual = frameColumns(rust);
  frameColumns(js).forEach(([name, expected], i) => {
    assert.equal(actual[i][0], name);
    const scale = expected.reduce(
      (max, value) => Math.max(max, Math.abs(value)),
      0
    );
    expected.forEach((value, t) => {
      assert.ok(
        Math.abs(value - actual[i][1][t]) <= scale * 1e-4,
        `${name}, frame ${t}`
      );
    });
  });
}

function pitchMatches(js, rust, count) {
  let same = 0;
  for (let t = 0; t < count; t++) {
    const expected = js.f0[t];
    const actual = rust.f0[t];
    same += Number(Boolean(expected) === Boolean(actual));
    if (expected && actual) {
      assert.ok(
        Math.abs(expected - actual) <= 0.1,
        `f0 frame ${t}: ${expected} vs ${actual}`
      );
    }
  }
  assert.ok(same / count >= 0.995, `voicing agreement ${same}/${count}`);
}

function formantsMatch(js, rust, count) {
  for (let c = 0; c < 3; c++) {
    let same = 0;
    for (let t = 0; t < count; t++) {
      const a = js.frequency[t * 4 + c];
      const b = rust.frequency[t * 4 + c];
      same += Number(Object.is(a, b) || Math.abs(a - b) <= 2);
    }
    assert.ok(same / count >= 0.99, `F${c + 1} agreement ${same}/${count}`);
  }
}

function codebookMatches(frames, kernels) {
  const book = decoderCodebook(DEFAULT_HEAD);
  const js = codebookQueries(frames, book, DEFAULT_HEAD, null);
  const rustBook = decoderCodebook(DEFAULT_HEAD, kernels);
  const rust = codebookQueries(frames, rustBook, DEFAULT_HEAD, kernels);
  const result = () => ({
    index: new Int32Array(16),
    cost: new Float64Array(16),
  });
  const expected = result();
  const actual = result();
  let same = 0;
  let count = 0;
  for (let t = 0; t < frames.count; t++) {
    if (frames.speech[t]) {
      js(t, expected);
      rust(t, actual);
      count++;
      same += Number(actual.index[0] === expected.index[0]);
    }
  }
  assert.ok(
    count > 0 && same / count >= 0.999,
    `codebook agreement ${same}/${count}`
  );
}

function timesMatch(js, rust) {
  for (const edge of ['start', 'end']) {
    assert.ok(
      Math.abs(js[edge] - rust[edge]) <= 0.001,
      `${edge}: ${js[edge]} vs ${rust[edge]}`
    );
  }
}

function textMatches(samples, sampleRate, level, languages = ['en']) {
  const options = { level, threads: 1, languages };
  const js = recognize(samples, sampleRate, { ...options, engine: 'js' });
  const rust = recognize(samples, sampleRate, { ...options, engine: 'rust' });
  assert.equal(rust.text, js.text);
  assert.equal(rust.ipa, js.ipa);
  assert.equal(rust.words.length, js.words.length);
  for (const [i, word] of js.words.entries()) {
    const other = rust.words[i];
    assert.equal(other.language, word.language);
    timesMatch(word, other);
    assert.equal(other.syllables.length, word.syllables.length);
    word.syllables.forEach((syllable, j) =>
      timesMatch(syllable, other.syllables[j])
    );
  }
}

it('matches word and syllable timing with French and English candidates', async () => {
  await createRecognitionEngine({ engine: 'rust', threads: 1 });
  for (const phrase of ['Je peux lire.', 'Deux amis.']) {
    const { samples, sampleRate } = synthesize(phrase, {
      lang: 'fr',
      tier: 'telephone',
      seed: 73,
      engine: 'js',
    });
    textMatches(samples, sampleRate, 'low', ['en', 'fr']);
  }
});

for (const [tier, level, rate] of [
  ['minimal', 'medium', 16000],
  ['telephone', 'low', 8000],
]) {
  it(`frames, pitch, formants, codebook and text match for ${tier}`, async () => {
    const { samples, sampleRate } = synthesize(FOX, {
      tier,
      seed: 1,
      engine: 'js',
    });
    const kernels = await createRecognitionEngine({
      engine: 'rust',
      threads: 1,
    });
    const js = analyzeFrames(samples, sampleRate, { rate });
    const rust = analyzeFrames(samples, sampleRate, { rate, kernels });
    framesMatch(js, rust);
    const jsPitch = trackPitch(js);
    const rustPitch = trackPitch(rust, { kernels });
    pitchMatches(jsPitch, rustPitch, js.count);
    formantsMatch(
      trackFormants(js, { pitch: jsPitch }),
      trackFormants(rust, { pitch: rustPitch }),
      js.count
    );
    codebookMatches(rust, kernels);
    textMatches(samples, sampleRate, level);
  });
}
