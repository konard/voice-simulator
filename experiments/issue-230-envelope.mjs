// Pool aligned transfer envelopes at three stages of each gesture. No
// recorded samples, phases, pitch tracks or sentence timings enter the table.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { loadVoice } from '../src/voice-file.js';
import { resample } from '../src/audio/resample.js';
import { mfcc, METRIC_DEFAULTS } from '../src/metrics/spectrum.js';
import { dtw } from '../src/metrics/dtw.js';
import { readWithResonances } from '../examples/issue-230/resonances.mjs';
import {
  energy,
  applyReaderResponse,
} from '../examples/issue-230/response.mjs';
import { readerPhrase } from '../examples/issue-230/phrasing.mjs';
import { groupPhones } from '../src/session/warp.js';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const table = JSON.parse(
  readFileSync('examples/issue-230/phrased-phones.json')
);
const rows = [...read('speech'), ...read('bookbot')];
const centres = Array.from({ length: 65 }, (_, i) => i * 125);
const bins = new Map();
const { window, hop } = METRIC_DEFAULTS;
for (const { id, text } of rows) {
  const ref = decodeWav(readFileSync(`${data}/${id}.wav`));
  const target = resample(ref.samples, ref.sampleRate, 16000);
  const draft = readWithResonances(text, head, table, {
    phrasing: readerPhrase,
    correction: 0,
  });
  const audio = applyReaderResponse(draft, table);
  const { path } = dtw(mfcc(audio.samples, 16000), mfcc(target, 16000));
  const db = energy(target, centres);
  const phones = groupPhones(draft.plan.segments);
  let p = 0;
  for (const [i, j] of path) {
    const time = i * hop + window / 2;
    while (p < phones.length && phones[p].end <= time) {
      p++;
    }
    const phone = phones[p];
    if (!phone || time < phone.start) {
      continue;
    }
    const key = phone.token.base;
    if (!bins.has(key)) {
      bins.set(key, [[], [], []]);
    }
    const phase = (time - phone.start) / (phone.end - phone.start);
    bins.get(key)[Math.min(2, Math.floor(3 * phase))].push(db[j]);
  }
}
const mean = (frames, k) =>
  frames.reduce((s, row) => s + row[k], 0) / frames.length;
const tableDb = {};
for (const [phone, stages] of bins) {
  const all = stages.flat();
  console.log(
    JSON.stringify({ phone, frames: stages.map((rows) => rows.length) })
  );
  // Shrink sparsely supported stages to the mean for the entire sound.
  const average = centres.map((_, i) => mean(all, i));
  tableDb[phone] = stages.map((frames) =>
    centres.map((_, i) =>
      Math.round(
        (4 * average[i] + frames.reduce((s, row) => s + row[i], 0)) /
          (4 + frames.length)
      )
    )
  );
}
writeFileSync(
  `${out}/envelopes.json`,
  JSON.stringify({ centres, source: rows.map((r) => r.id), table: tableDb })
);
