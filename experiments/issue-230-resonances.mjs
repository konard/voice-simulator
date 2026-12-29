// Use --sweep for calibration controls. The comparison never fits a speaker
// from one of the recordings being scored.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  readWithResonances,
  sourceSettings,
} from '../examples/issue-230/resonances.mjs';
import { loadVoice } from '../src/voice-file.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { relativeError } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const rows = [
  ...read('speech'),
  ...read('bookbot'),
  {
    id: 'Apollo',
    text: 'It would once again carry a boilerplate Apollo Command and Service Module.',
  },
];
const table = JSON.parse(readFileSync('examples/issue-230/phones.json'));
function measure({ id, text }, settings, save = false) {
  const audio = readWithResonances(text, head, table, settings);
  const ref = decodeWav(
    readFileSync(id === 'Apollo' ? `${out}/apollo.wav` : `${data}/${id}.wav`)
  );
  const { lsd, mcd, f0 } = compareRecordings(ref, audio, { formants: false });
  console.log(
    JSON.stringify({
      id,
      settings,
      lsd,
      mcd,
      f0: f0.rmseCents,
      vde: f0.vde,
      relativeError: relativeError(ref, audio),
    })
  );
  if (save) {
    writeFileSync(
      `${out}/${id}-resonances.wav`,
      encodeWav(audio.samples, audio.sampleRate)
    );
  }
}
if (process.argv.includes('--sweep')) {
  for (const adjustments of [
    {},
    {
      tenseness: 0.68,
      breathiness: 0.08,
      glottalChink: 0.15,
      aspirationLevel: 0.7,
    },
    {
      tenseness: 0.55,
      breathiness: 0.22,
      glottalChink: 0.55,
      aspirationLevel: 1.25,
      accentStrength: 1.15,
      pitchRange: 4.5,
    },
    {
      tenseness: 0.48,
      breathiness: 0.17,
      glottalChink: 0.25,
      aspirationLevel: 0.8,
      pitchRange: 5.5,
    },
    sourceSettings,
  ]) {
    measure(rows[0], {
      adjustments,
      strength: 0.75,
      correction: 0,
      oversample: false,
    });
  }
  for (const strength of [0.55, 0.75]) {
    for (const correction of [0, 0.5, 1]) {
      measure(rows[0], { strength, correction, oversample: false });
    }
  }
} else {
  for (const row of rows) {
    measure(row, { oversample: false });
    measure(row, { oversample: true }, true);
  }
}
