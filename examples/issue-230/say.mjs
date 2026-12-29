// Run with a destination WAV and English text. Only the two JSON files are inputs.
import { URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeWav } from '../../src/audio/wav.js';
import { synthesize } from '../../src/synthesize.js';
import { loadVoice } from '../../src/voice-file.js';
import { applyReaderResponse } from './response.mjs';
import { readWithResonances, readInStudio } from './resonances.mjs';
import { readerPhrase } from './phrasing.mjs';
import { readArticulated } from './articulation.mjs';
const narration = process.argv[2] === '--narrated';
const articulated = narration || process.argv[2] === '--articulated';
const layers = articulated || process.argv[2] === '--layers';
const phrasing = process.argv[2] === '--phrasing' ? readerPhrase : undefined;
const withResonances = Boolean(phrasing) || process.argv[2] === '--resonances';
const [destination, ...words] = process.argv.slice(
  layers || withResonances ? 3 : 2
);
if (!destination || !words.length) {
  throw new Error('Expected output.wav and English text');
}
const read = (name) =>
  JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const { head } = loadVoice(read('reader.json'));
const text = words.join(' ');
const table = read(
  layers ? 'envelopes.json' : phrasing ? 'phrased-phones.json' : 'phones.json'
);
const { samples, sampleRate } = layers
  ? articulated
    ? readArticulated(text, head, table, { narration })
    : readInStudio(text, head, table)
  : withResonances
    ? readWithResonances(text, head, table, {
        phrasing,
        correction: phrasing ? table.strength : 1,
      })
    : applyReaderResponse(
        synthesize(text, {
          head,
          lang: 'en',
          tier: 'wideband',
          engine: 'js',
        }),
        table
      );
writeFileSync(destination, encodeWav(samples, sampleRate));
