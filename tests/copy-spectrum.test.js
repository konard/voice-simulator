import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'test-anywhere';
import { decodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { copyRecording } from '../src/session/copy.js';
import { renderScore } from '../src/session/score.js';
import { fitSpectrum, applySpectrum } from '../src/session/copy-spectrum.js';

describe('recording-guided copy', () => {
  it('replays a calibrated score and improves the first 1.5 s of LJ Speech', () => {
    const { samples, sampleRate } = decodeWav(
      readFileSync('dev/log/issues/230/pulls/231/data/LJ037-0171.wav')
    );
    const input = samples.slice(0, Math.floor(sampleRate * 1.5));
    const trace = [];
    const transcript = 'The examination and test';
    const copy = copyRecording(input, sampleRate, {
      voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
      transcript,
      languages: ['en'],
      tier: 'wideband',
      engine: 'js',
      matchSpectrum: true,
      trace: (event) => trace.push(event),
    });
    assert.equal(copy.recognition.text, transcript);
    assert.equal(copy.score.words[1].text, 'examination');
    assert.equal(copy.score.words[1].confidence, 0);
    assert.equal(copy.samples.length, 24000);
    assert.deepEqual(trace, [
      { stage: 'copy-spectrum', rate: 16000, frames: 188, bands: 129 },
    ]);
    const score = JSON.parse(JSON.stringify(copy.score));
    const replay = renderScore(score, { engine: 'js' });
    assert.deepEqual(replay.samples, copy.samples);
    const plain = renderScore(
      { ...score, spectrum: undefined },
      { engine: 'js' }
    );
    const baseline = compareRecordings({ samples: input, sampleRate }, plain);
    assert.ok(copy.metrics.mcd < baseline.mcd * 0.5);
    assert.ok(copy.metrics.lsd < baseline.lsd * 0.75);
    assert.ok(copy.metrics.f0.rmseCents < baseline.f0.rmseCents);
    // A gain track cannot speak without the simulated source.
    score.loudness.values.fill(0);
    const silent = renderScore(score, { engine: 'js', tier: 'telephone' });
    assert.equal(silent.samples.length, 12000);
    assert.ok(silent.samples.every((value) => value === 0));
  });
  it('preserves identity through partial frames and rate changes', () => {
    for (const sampleRate of [8000, 11025, 16000, 44100]) {
      const samples = Float32Array.from(
        { length: 537 },
        (_, i) => Math.cos(i * 0.4) / 2
      );
      const audio = { samples, sampleRate };
      const spectrum = fitSpectrum(audio, audio);
      const out = applySpectrum(samples, sampleRate, spectrum);
      assert.ok(out.every((value, i) => Math.abs(value - samples[i]) < 1e-6));
      assert.ok(spectrum.gains.every((row) => row.every((db) => db === 0)));
    }
  });
  it('rejects invalid controls and empty transcripts', () => {
    const samples = new Float32Array(123);
    const gains = [Array(65).fill(37)];
    assert.throws(
      () => applySpectrum(samples, 8000, { rate: 8000, gains }),
      /spectrum/
    );
    assert.throws(
      () => applySpectrum(samples, 8000, { rate: 8000, gains: [[0]] }),
      /spectrum/
    );
    assert.throws(
      () => copyRecording(samples, 8000, { transcript: ' ' }),
      /transcript/
    );
  });
  it('rejects holes in edited gains and rates outside the audio range', () => {
    const samples = new Float32Array(80);
    const row = Array(65).fill(0);
    const spectrum = { rate: 8000, gains: [row] };
    const missingBand = row.slice();
    delete missingBand[4];
    for (const gains of [[missingBand], Array(1)]) {
      assert.throws(
        () => applySpectrum(samples, 8000, { ...spectrum, gains }),
        /Invalid score spectrum/
      );
    }
    assert.throws(() => applySpectrum(samples, 1, spectrum), /8000/);
  });
});
