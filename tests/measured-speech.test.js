/** Public-domain speech used for #230. The second transcript stays out of fitting. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'test-anywhere';
import { decodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { presetHeadConfig } from '../src/head-config.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { synthesize } from '../src/synthesize.js';

const path = 'dev/log/issues/230/pulls/231/data';
const rows = JSON.parse(readFileSync(`${path}/speech.json`));
describe('public speech controls', () => {
  it('matches every pinned audio clip byte for byte', () => {
    const { datasets } = JSON.parse(readFileSync('datasets/registry.json'));
    for (const id of ['ljspeech-excerpts', 'common-voice-22-yellow']) {
      const { source, redistribution } = datasets.find(
        (entry) => entry.id === id
      );
      assert.equal(redistribution, true);
      for (const { name, size, sha256 } of source.files) {
        if (name.endsWith('.tsv')) {
          continue;
        }
        const bytes = readFileSync(`${path}/${name}`);
        assert.equal(bytes.length, size);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
      }
    }
  });
  it('reduces mel cepstral distance on the unseen LJ sentence', () => {
    const { id, text } = rows.find((row) => row.role === 'held out');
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
    const distance = (audio) =>
      compareRecordings(input, audio, { formants: false });
    const baseline = distance(render(presetHeadConfig('female')));
    const draft = render(reader.head);
    assert.ok(distance(draft).mcd < baseline.mcd - 3);
    const table = JSON.parse(
      readFileSync('examples/issue-230/phones.json', 'utf8')
    );
    assert.equal(table.source, rows[0].id);
    const calibrated = distance(applyReaderResponse(draft, table));
    assert.ok(calibrated.mcd < baseline.mcd - 9);
    assert.ok(calibrated.lsd < baseline.lsd);
  });
});
