// Use the six pitch calibration readings for a second table. Fit the
// residual after rendering the new source, pitch and resonance settings.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { readWithResonances } from '../examples/issue-230/resonances.mjs';
import { readerPhrase } from '../examples/issue-230/phrasing.mjs';
import { calibrate } from './issue-230-bands.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const pairs = [...read('speech'), ...read('bookbot')].map(({ id, text }) => ({
  id,
  reference: decodeWav(readFileSync(`${data}/${id}.wav`)),
  audio: readWithResonances(text, head, null, {
    phrasing: readerPhrase,
    correction: 0,
  }),
}));
const { centres, table } = calibrate(pairs);
const source = pairs.map(({ id }) => id);
let best;
for (const strength of [0, 0.75, 1, 1.25, 1.5]) {
  const params = { centres, table, source, strength, span: 2 };
  let sum = 0;
  for (const { id, reference, audio } of pairs) {
    const test = strength ? applyReaderResponse(audio, params) : audio;
    const { lsd, mcd, f0 } = compareRecordings(reference, test, {
      formants: false,
    });
    const cost = lsd + mcd / 10 + f0.rmseCents / 500;
    console.log(
      JSON.stringify({ id, strength, lsd, mcd, f0: f0.rmseCents, cost })
    );
    sum += cost;
  }
  const mean = sum / pairs.length;
  console.log(JSON.stringify({ strength, mean }));
  if (!best || mean < best.mean) {
    best = { mean, params };
  }
}
writeFileSync(`${out}/phrased-phones.json`, JSON.stringify(best.params));
