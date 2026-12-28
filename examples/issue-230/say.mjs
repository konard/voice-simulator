// Run with a destination WAV and English text. Only the two JSON files are inputs.
import { URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeWav } from '../../src/audio/wav.js';
import { synthesize } from '../../src/synthesize.js';
import { loadVoice } from '../../src/voice-file.js';
import { applyReaderResponse } from './response.mjs';
const [destination, ...words] = process.argv.slice(2);
if (!destination || !words.length) {
  throw new Error('Expected output.wav and English text');
}
const read = (name) =>
  JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const { head } = loadVoice(read('reader.json'));
const draft = synthesize(words.join(' '), {
  head,
  lang: 'en',
  tier: 'wideband',
  engine: 'js',
});
const { samples, sampleRate } = applyReaderResponse(draft, read('phones.json'));
writeFileSync(destination, encodeWav(samples, sampleRate));
