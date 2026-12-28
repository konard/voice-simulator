import { readerPhrase } from '../examples/issue-230/phrasing.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { loadVoice } from '../src/voice-file.js';
import { synthesize } from '../src/synthesize.js';
import { presetHeadConfig } from '../src/head-config.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { compareRecordings } from '../src/metrics/compare.js';
import { readWithResonances } from '../examples/issue-230/resonances.mjs';
import { relativeError, report } from './issue-230-levels.mjs';
const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const table = JSON.parse(readFileSync('examples/issue-230/phones.json'));
const refit = JSON.parse(
  readFileSync('examples/issue-230/phrased-phones.json')
);
const rows = [
  ...read('speech'),
  ...read('bookbot'),
  {
    id: 'Apollo',
    text: 'It would once again carry a boilerplate Apollo Command and Service Module.',
  },
];
function evaluate({ id, text }, phrasing, save = false, label = 'phrasing') {
  const render = (config) =>
    synthesize(text, {
      head: config,
      lang: 'en',
      tier: 'wideband',
      engine: 'js',
    });
  const audio =
    label === 'stock'
      ? render(presetHeadConfig('female'))
      : label === 'reader'
        ? applyReaderResponse(render(head), table)
        : label === 'refit'
          ? readWithResonances(text, head, refit, {
              phrasing,
              correction: refit.strength,
            })
          : readWithResonances(text, head, table, { phrasing });
  const ref = decodeWav(
    readFileSync(id === 'Apollo' ? `${out}/apollo.wav` : `${data}/${id}.wav`)
  );
  const { lsd, mcd, f0, timing } = compareRecordings(ref, audio, {
    formants: false,
  });
  const row = {
    id,
    label,
    phrasing,
    lsd,
    mcd,
    f0: f0.rmseCents,
    bias: f0.meanCents,
    vde: f0.vde,
    correlation: f0.correlation,
    timing: timing.rmsSeconds,
    pitch: report(audio).pitchPercentiles,
    relativeError: relativeError(ref, audio),
  };
  console.log(JSON.stringify(row));
  if (save) {
    writeFileSync(
      `${out}/${id}-${label}.wav`,
      encodeWav(audio.samples, audio.sampleRate)
    );
  }
  return row;
}
if (process.argv.includes('--refit')) {
  for (const row of rows) {
    evaluate(row, readerPhrase, true, 'refit');
  }
} else if (process.argv.includes('--held')) {
  const held = read('bookbot-held');
  for (const label of ['stock', 'reader', 'resonances', 'phrasing', 'refit']) {
    const settings = ['phrasing', 'refit'].includes(label)
      ? readerPhrase
      : undefined;
    const scores = held.map((row) =>
      evaluate(row, settings, row.id === 'LJ001-0008', label)
    );
    const mean = {};
    for (const key of ['f0', 'lsd', 'mcd', 'vde', 'timing', 'relativeError']) {
      mean[key] =
        scores.reduce((sum, row) => sum + row[key], 0) / scores.length;
    }
    console.log(JSON.stringify({ id: 'mean', label, ...mean }));
  }
} else if (process.argv.includes('--sweep')) {
  evaluate(rows[0]);
  for (const onset of [3, 6]) {
    for (const fall of [2, 4]) {
      for (const accent of [0.33, 0.67]) {
        evaluate(rows[0], { onset, fall, accent });
      }
    }
  }
} else {
  for (const row of rows) {
    evaluate(
      row,
      process.argv.includes('--first')
        ? { onset: 6, fall: 2, accent: 0.33 }
        : readerPhrase,
      true
    );
  }
}
