/** Public-domain speech used for #230. The head and first IPA table use LJ037-0171. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'test-anywhere';
import { decodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { presetHeadConfig } from '../src/head-config.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { shapeGesture } from '../examples/issue-230/envelope.mjs';
import { drive, inStudio } from '../examples/issue-230/layers.mjs';
import { prepareUtterance, synthesize } from '../src/synthesize.js';
import {
  readInStudio,
  readWithResonances,
} from '../examples/issue-230/resonances.mjs';
import { readerPhrase } from '../examples/issue-230/phrasing.mjs';

const path = 'dev/log/issues/230/pulls/231/data';
const rows = JSON.parse(readFileSync(`${path}/speech.json`));
const envelopes = JSON.parse(readFileSync('examples/issue-230/envelopes.json'));
describe('public speech controls', () => {
  it('matches every pinned audio clip byte for byte', () => {
    const { datasets } = JSON.parse(readFileSync('datasets/registry.json'));
    for (const id of [
      'ljspeech-excerpts',
      'common-voice-22-apollo',
      'common-voice-22-yellow',
      'freesound-855590',
      'freesound-573225',
      'freesound-564396',
      'librivox-aesop-en-22',
    ]) {
      const { source, redistribution } = datasets.find(
        (entry) => entry.id === id
      );
      assert.equal(redistribution, true);
      for (const { name, size, sha256 } of source.files) {
        const bytes = readFileSync(`${path}/${name}`);
        assert.equal(bytes.length, size);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
      }
    }
  });
  const excerpts = JSON.parse(readFileSync(`${path}/bookbot.json`));
  const held = JSON.parse(readFileSync(`${path}/bookbot-held.json`));
  it('matches the Bookbot transcripts and recordings in row order', () => {
    const { datasets } = JSON.parse(readFileSync('datasets/registry.json'));
    const { source } = datasets.find(
      (entry) => entry.id === 'ljspeech-bookbot'
    );
    const fresh = JSON.parse(readFileSync(`${path}/bookbot-fresh.json`));
    const all = [...excerpts, ...held, ...fresh];
    assert.equal(all.length, source.length);
    const texts = all.map((row) => row.text).join('\n');
    assert.equal(
      createHash('sha256').update(texts).digest('hex'),
      source.textSha256
    );
    for (const [index, row] of all.entries()) {
      assert.equal(row.index, index);
      const bytes = readFileSync(`${path}/${row.id}.wav`);
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        row.sha256
      );
    }
  });
  it('keeps a silent source silent through pressure, filtering and room decay', () => {
    const { plan } = prepareUtterance('Now.', { lang: 'en' });
    const { lungPressure, loudness } = plan.channels;
    lungPressure.fill(0);
    loudness.fill(0);
    drive(plan);
    assert.ok(lungPressure.every((v) => v === 0));
    assert.ok(loudness.every((v) => v === 0));
    const samples = new Float32Array(Math.ceil(plan.duration * 16000));
    const filtered = shapeGesture(
      { plan, samples, sampleRate: 16000 },
      envelopes,
      0.8,
      3
    );
    const room = inStudio(filtered, 20);
    assert.equal(room.samples.length, samples.length + 4000);
    assert.ok(room.samples.every((v) => v === 0));
  });
  function compareReader({ id, text }) {
    const input = decodeWav(readFileSync(`${path}/${id}.wav`));
    const reader = loadVoice(
      readFileSync('examples/issue-230/reader.json', 'utf8')
    );
    function render(head) {
      return synthesize(text, {
        head,
        lang: 'en',
        tier: 'wideband',
        engine: 'js',
      });
    }
    // compareRecordings trims silence, including part of the room decay.
    const distance = (audio) => ({
      ...compareRecordings(input, audio, { formants: false }),
      renderedSeconds: audio.samples.length / audio.sampleRate,
    });
    const baseline = distance(render(presetHeadConfig('female')));
    const draft = render(reader.head);
    const table = JSON.parse(
      readFileSync('examples/issue-230/phones.json', 'utf8')
    );
    assert.equal(table.source, rows[0].id);
    const calibrated = distance(applyReaderResponse(draft, table));
    return {
      baseline,
      head: distance(draft),
      calibrated,
      layers: () => distance(readInStudio(text, reader.head, envelopes)),
      withResonances: (phrasing, response = table, correction = 1) =>
        distance(
          readWithResonances(text, reader.head, response, {
            phrasing,
            correction,
          })
        ),
    };
  }
  it('reduces mel cepstral distance on the unseen LJ sentence', () => {
    const { baseline, head, calibrated } = compareReader(
      rows.find((row) => row.role === 'held out')
    );
    assert.ok(head.mcd < baseline.mcd - 3);
    assert.ok(calibrated.mcd < baseline.mcd - 9);
    assert.ok(calibrated.lsd < baseline.lsd);
  });
  it('reduces mel cepstral distance on a short Bookbot passage', () => {
    const { baseline, calibrated, withResonances } = compareReader(excerpts[1]);
    assert.ok(calibrated.mcd < baseline.mcd - 7);
    const resonance = withResonances();
    assert.ok(resonance.mcd < calibrated.mcd - 5);
    // This line participated in the four-parameter pitch fit.
    const phrased = withResonances(readerPhrase);
    assert.ok(phrased.f0.rmseCents < resonance.f0.rmseCents - 60);
    assert.ok(phrased.f0.correlation > 0.7);
    assert.equal(phrased.duration.test, resonance.duration.test);
  });
  it('renders a passage outside both calibration sets', () => {
    const { baseline, withResonances, layers } = compareReader(held.at(-1));
    const phrased = withResonances(readerPhrase);
    assert.ok(phrased.mcd < baseline.mcd - 10);
    assert.ok(phrased.f0.rmseCents < baseline.f0.rmseCents);
    assert.ok(phrased.f0.voicedFrames > 30);
    const refit = JSON.parse(
      readFileSync('examples/issue-230/phrased-phones.json')
    );
    assert.deepEqual(
      refit.source,
      [...rows, ...excerpts].map(({ id }) => id)
    );
    const corrected = withResonances(readerPhrase, refit, refit.strength);
    assert.ok(corrected.mcd < phrased.mcd - 3);
    assert.ok(corrected.lsd < phrased.lsd - 0.5);
    assert.equal(corrected.duration.test, phrased.duration.test);
    assert.deepEqual(envelopes.source, refit.source);
    const studio = layers();
    assert.ok(studio.mcd < corrected.mcd - 2);
    assert.ok(studio.lsd < corrected.lsd - 0.2);
    assert.ok(
      Math.abs(studio.renderedSeconds - corrected.renderedSeconds - 0.25) <
        0.001
    );
  });
});
