import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { it } from 'test-anywhere';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { correctDelay, matchWord } from '../examples/issue-230/delay.mjs';
import { mixAtSnr, relativeError } from '../experiments/issue-230-levels.mjs';
import { reduceBackground } from '../src/session/copy-spectrum.js';
import { fitTube, renderTube } from '../examples/issue-230/tube.mjs';
import { refine } from '../examples/issue-230/refine.mjs';
import { bestCommonError } from '../experiments/issue-230-repetitions.mjs';
import {
  boundaries,
  narratorPassages,
  transferIds,
} from '../experiments/issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const read = (name) => readFileSync(`${data}/${name}`);
const index = JSON.parse(
  read('annotations/annotations.js')
    .toString()
    .trim()
    .slice('globalThis.voiceAnnotations = '.length, -1)
);

function checkWord(word, planned, label) {
  assert.equal(word.ipa, planned.ipa);
  assert.ok(planned.syllables.length > 0);
  assert.equal(word.text, label.text);
  for (const field of ['start', 'end']) {
    assert.equal(word.reference[field], label[field]);
    assert.equal(word.model[field], planned[field]);
  }
  for (const s of [word.reference, word.model]) {
    assert.ok(s.start < s.end);
    assert.ok(s.rms <= s.peak && s.peak <= 0);
    assert.ok(s.voiced >= 0 && s.voiced <= 100);
  }
  assert.ok(word.lsd >= 0 && word.mcd >= 0);
}

it('indexes every spoken word with the corresponding render, syllables and acoustic frames', () => {
  const labels = boundaries();
  assert.deepEqual(Object.keys(index), Object.keys(labels));
  const counts = [0, 0, 0];
  for (const [id, clip] of Object.entries(index)) {
    assert.ok(read(clip.original).length);
    const wav = decodeWav(read(clip.simulation));
    const tracks = JSON.parse(gunzipSync(read(`annotations/${id}.json.gz`)));
    assert.equal(tracks.hopMs, 10);
    assert.equal(
      tracks.simulated.length,
      Math.ceil((wav.samples.length * 100) / wav.sampleRate)
    );
    for (const track of [tracks.measured, tracks.simulated]) {
      assert.ok(track.every((frame) => frame.length === tracks.columns.length));
    }
    const words = clip.phrases.flatMap((p) => p.words);
    const marked = labels[id].flat();
    assert.equal(words.length, marked.length);
    assert.equal(words.length, tracks.planned.length);
    words.forEach((word, i) => checkWord(word, tracks.planned[i], marked[i]));
    for (const [side, track] of [
      ['reference', tracks.measured],
      ['model', tracks.simulated],
    ]) {
      let last = 0;
      for (const { words, ...phrase } of clip.phrases) {
        assert.equal(phrase[side].start, words[0][side].start);
        assert.equal(phrase[side].end, words.at(-1)[side].end);
        for (const word of words) {
          assert.ok(word[side].start >= last);
          last = word[side].end;
        }
      }
      assert.ok(last <= track.length * tracks.hopMs);
    }
    counts[0]++;
    counts[1] += clip.phrases.length;
    counts[2] += words.length;
  }
  assert.deepEqual(counts, [20, 95, 482]);
  const fable = JSON.parse(gunzipSync(read('annotations/librivox.json.gz')));
  assert.equal(fable.measured.length, 8188);
});

it('keeps the three transfer passages separate and gives every narrated word its own clock', () => {
  assert.equal(narratorPassages(false).length, 11);
  assert.deepEqual(
    narratorPassages(true).map(([id]) => id),
    transferIds
  );
  for (const id of ['LJ001-0009', ...transferIds]) {
    const clip = index[id];
    const wav = decodeWav(read(clip.narration));
    let end = 0;
    for (const phrase of clip.phrases) {
      assert.equal(phrase.narrated.start, phrase.words[0].narrated.start);
      for (const word of phrase.words) {
        assert.ok(word.narrated.start >= end);
        assert.ok(word.narrated.start < word.narrated.end);
        end = word.narrated.end;
      }
      assert.equal(phrase.narrated.end, end);
    }
    assert.ok(end <= (1000 * wav.samples.length) / wav.sampleRate);
    const articulated = decodeWav(read(`${id}-articulated.wav`));
    assert.equal(
      articulated.samples.length,
      decodeWav(read(clip.simulation)).samples.length
    );
  }
  const purpose = index['LJ001-0009'].phrases[0].words.at(-1);
  assert.ok(purpose.narrated.end < purpose.reference.end);
  assert.ok(purpose.narrated.end < purpose.model.end);
});

it('reduces residual spectral error on both readings of book without replacing a silent source', () => {
  for (const id of ['LJ001-0004', 'LJ001-0007']) {
    const clip = index[id];
    const { start, end } = clip.phrases
      .flatMap((p) => p.words)
      .find((w) => /^book\b/.test(w.text)).reference;
    const ref = decodeWav(read(clip.original));
    const source = decodeWav(read(`${id}-book-0.19-0.wav`));
    const reference = {
      sampleRate: 16000,
      samples: resample(ref.samples, ref.sampleRate, 16000).slice(
        start * 16,
        end * 16
      ),
    };
    const measured = (audio) =>
      compareRecordings(reference, audio, { formants: false });
    const first = measured(refine(reference, source, 1).next().value.audio);
    const final = measured(
      Array.from(refine(reference, source, 8)).at(-1).audio
    );
    assert.ok(final.lsd < first.lsd - 1.5);
    assert.ok(final.mcd < first.mcd - 10);
    const saved = measured(decodeWav(read(`${id}-book-0.19-refine-64.wav`)));
    assert.ok(saved.lsd < final.lsd && saved.mcd < final.mcd);
    const timed = decodeWav(read(`${id}-book-0.19-timed.wav`));
    assert.ok(relativeError(reference, timed) < 0.7);
    assert.ok(measured(timed).lsd < saved.lsd);
    source.samples.fill(0);
    for (const { audio } of refine(reference, source, 2)) {
      assert.ok(audio.samples.every((v) => v === 0));
    }
  }
});

it('aligns a short simulated source with bounded clock changes and preserves silence', () => {
  const signal = () => ({ samples: new Float32Array(379), sampleRate: 16000 });
  const source = signal(),
    target = signal();
  for (const i of [90, 240, 330]) {
    source.samples[i] = 0.5;
    target.samples[i + 12] = 0.5;
  }
  const fixed = correctDelay(target, source, 0);
  assert.deepEqual(fixed.delays, [12, 12, 12, 12]);
  assert.deepEqual(fixed.samples, target.samples);
  const matched = matchWord(target, source);
  assert.equal(matched.clocks.length, 7);
  assert.ok(relativeError(target, matched) < relativeError(target, source));
  matched.clocks.forEach((delays, pass) => {
    assert.equal(delays.length, 4);
    delays.forEach((delay, i) => {
      assert.ok(Math.abs(delay) <= 64);
      if (i) {
        assert.ok(Math.abs(delay - delays[i - 1]) <= (pass === 0 ? 8 : 2));
      }
    });
  });
  assert.deepEqual(correctDelay(target, signal()).samples, signal().samples);
  assert.throws(
    () => matchWord(target, { ...source, sampleRate: 8000 }),
    RangeError
  );
  assert.throws(
    () => correctDelay(target, { ...source, samples: new Float32Array(378) }),
    RangeError
  );
  assert.throws(() => matchWord(target, source, 0), RangeError);
});

it('bounds the error of a single isolated word against two takes', () => {
  assert.equal(bestCommonError([1], [1, 0]), 0);
  assert.equal(bestCommonError([1], [-1]), 1);
  assert.equal(bestCommonError([1], [2]), 1 / 3);
  assert.equal(bestCommonError([1], [0, 1]), Math.sqrt(2) / 2);
  assert.throws(() => bestCommonError([0], [1]), RangeError);
  const takes = ['LJ001-0004', 'LJ001-0007'].map((id) => {
    const clip = index[id];
    const { start, end } = clip.phrases
      .flatMap((p) => p.words)
      .find((w) => /^book\b/.test(w.text)).reference;
    const wav = decodeWav(read(clip.original));
    return resample(wav.samples, wav.sampleRate, 16000).slice(
      start * 16,
      end * 16
    );
  });
  const bound = bestCommonError(...takes);
  assert.ok(bound > 0.5 && bound <= 1);
  const isolated = decodeWav(read('book-reader.wav'));
  const errors = takes.map((samples) =>
    relativeError({ samples, sampleRate: 16000 }, isolated)
  );
  assert.ok(Math.max(...errors) >= bound);
});

it('scatters a single pulse and leaves the unexcited lattice silent', () => {
  const rows = Array.from({ length: 2 }, () => [0.5, ...Array(14).fill(0)]);
  const score = { rows, length: 3, pulses: [0, 1] };
  // The first returning wave subtracts half the previous output.
  const result = renderTube(score);
  assert.deepEqual(
    result.samples,
    Float32Array.of(1, 0.95 - 0.5, 0.95 ** 2 - 0.5 * 0.45)
  );
  assert.ok(renderTube({ ...score, pulses: [] }).samples.every((x) => x === 0));
  assert.deepEqual(
    fitTube({ samples: new Float32Array(163), sampleRate: 16000 }).pulses,
    []
  );
  assert.throws(() => fitTube(result, { limit: 6 }), /pulse/);
});

it('reconstructs “our” through the tube when the wind changes after calibration', () => {
  const id = 'LJ001-0009';
  const { start, end } = boundaries()
    [id].flat()
    .find((x) => x.text === 'our');
  const audio = decodeWav(read(`${id}.wav`));
  const reference = resample(audio.samples, audio.sampleRate, 16000)
    .slice(start * 16, end * 16)
    .map((x) => x * 0.5);
  // The first 400 ms of the WAV fixture contain wind alone.
  const { samples, sampleRate } = decodeWav(read('LJ001-0004-wind.wav'));
  assert.equal(sampleRate, 16000);
  const offset = 128 * 16;
  const mix = mixAtSnr(reference, samples.slice(0, 6400), offset, 20);
  const score = fitTube({
    samples: reduceBackground(mix, sampleRate, 128),
    sampleRate,
  });
  const rendered = renderTube(score);
  const output = decodeWav(encodeWav(rendered.samples, sampleRate));
  const error = (input) =>
    relativeError(
      { samples: reference, sampleRate },
      { samples: input.slice(offset), sampleRate }
    );
  assert.ok(Math.abs(error(mix) - 0.1) < 1e-6);
  assert.ok(error(output.samples) < 0.05);
});

it('reproduces both tube clips from pulses and reflections and checks a straight tube refit', () => {
  for (const id of ['LJ001-0004', 'LJ001-0007']) {
    const prefix = `${id}-book-0.19-`;
    const original = decodeWav(read(`${prefix}reference.wav`));
    const score = JSON.parse(JSON.stringify(fitTube(original)));
    assert.deepEqual(Object.keys(score), ['length', 'rows', 'pulses']);
    const counts = new Uint8Array(Math.ceil(score.length / 6));
    for (let i = 0; i < score.pulses.length; i += 2) {
      const t = score.pulses[i];
      assert.ok(t >= 0 && t < score.length && (!i || t > score.pulses[i - 2]));
      assert.ok(++counts[Math.floor(t / 6)] <= 4);
    }
    const result = renderTube(score);
    const wav = encodeWav(result.samples, result.sampleRate);
    assert.deepEqual(wav, new Uint8Array(read(`${prefix}tube.wav`)));
    assert.ok(relativeError(original, decodeWav(wav)) < 0.01);
    const straight = fitTube(original, { straight: true });
    assert.ok(straight.pulses.length > score.pulses.length);
    assert.ok(relativeError(original, renderTube(straight)) > 0.05);
    assert.ok(
      relativeError(original, renderTube(fitTube(original, { limit: 5 }))) <
        0.01
    );
  }
});

it('replays a third book from the windy input and checks the order of the three audio cuts', () => {
  const id = 'LJ001-0102';
  const recording = decodeWav(read(`${id}.wav`));
  const rate = 16000;
  const clip = (samples) => ({ samples, sampleRate: rate });
  const word = index[id].phrases[0].words[4];
  assert.equal(word.text, 'book');
  const { start, end } = word.reference;
  const original = resample(recording.samples, recording.sampleRate, rate)
    .slice(start * 16, end * 16)
    .map((v) => 0.5 * v);
  const input = decodeWav(read('LJ001-0102-book-comparison.wav'));
  assert.equal(input.sampleRate, rate);
  const stride = original.length + 4800;
  const { samples } = input;
  assert.equal(samples.length, 2 * stride + original.length);
  const first = samples.slice(0, original.length);
  const mixture = samples.slice(stride, stride + original.length);
  const last = samples.slice(2 * stride);
  assert.ok(relativeError(clip(original), clip(first)) < 0.001);
  assert.ok(
    Math.abs(relativeError(clip(original), clip(mixture)) - 0.1) < 0.0001
  );
  const offset = 128 * 16;
  const mix = samples.slice(stride - offset, stride + original.length);
  const reduced = reduceBackground(mix, rate, 128);
  const replay = renderTube(fitTube(clip(reduced)));
  const pcm = decodeWav(encodeWav(replay.samples, rate)).samples;
  assert.deepEqual(pcm.slice(offset), last);
  assert.ok(relativeError(clip(original), clip(last)) < 0.05);
});
