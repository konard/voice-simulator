// Render from text first. The recordings are used only in the scoring step.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { readArticulated } from '../examples/issue-230/articulation.mjs';
import { readInStudio } from '../examples/issue-230/resonances.mjs';
import { loadVoice } from '../src/voice-file.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { report, relativeError } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230/articulation';
mkdirSync(out, { recursive: true });
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const envelopes = JSON.parse(readFileSync('examples/issue-230/envelopes.json'));
const summary = { control: [], articulated: [] };
const mae = (xs, ys) =>
  xs.reduce((sum, x, i) => sum + Math.abs(x - ys[i]), 0) / xs.length;
const rows = [
  { id: 'new', text: 'Could Jane choose the thin blue book?' },
  { id: 'yellow', text: 'The yellow fish swam across the lake.' },
  {
    id: 'Apollo',
    text: 'It would once again carry a boilerplate Apollo Command and Service Module.',
  },
  // Match the spoken wording and punctuation in the archived player.
  ...JSON.parse(readFileSync(`${data}/bookbot-held.json`)).map(
    ({ id, text }) => ({
      id,
      text: text
        .replace(/,$/, '.')
        .replace('"forty-two line Bible"', 'forty two line Bible')
        .replace('1455', 'fourteen fifty five'),
    })
  ),
];
for (const { id, text } of rows) {
  const control = readInStudio(text, head, envelopes);
  const candidate = readArticulated(text, head, envelopes);
  const ref =
    id !== 'new' &&
    decodeWav(
      readFileSync(
        id.startsWith('LJ')
          ? `${data}/${id}.wav`
          : `experiments/out/230/${id.toLowerCase()}.wav`
      )
    );
  const target = ref && report(ref);
  if (ref) {
    console.log(JSON.stringify({ id, label: 'recording', ...target }));
  }
  for (const [label, audio] of Object.entries({
    control,
    articulated: candidate,
  })) {
    const wav = encodeWav(audio.samples, audio.sampleRate);
    if (id !== 'new' && label === 'control') {
      assert.ok(
        Buffer.from(wav).equals(readFileSync(`${data}/${id}-fitted.wav`)),
        id
      );
    }
    writeFileSync(`${out}/${id}-${label}.wav`, wav);
    const test = decodeWav(wav);
    const scores = {};
    const stats = report(test);
    if (ref) {
      const { lsd, mcd, f0, timing } = compareRecordings(ref, test, {
        formants: false,
      });

      Object.assign(scores, {
        bandError: mae(stats.bandDb, target.bandDb),
        pitchError: mae(stats.pitchPercentiles, target.pitchPercentiles),
        voicedError: Math.abs(stats.voiced - target.voiced),
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        timing: timing.rmsSeconds,
        error: relativeError(ref, test),
      });
      if (id.startsWith('LJ')) {
        summary[label].push(scores);
      }
    }
    console.log(JSON.stringify({ id, label, ...scores, ...stats }));
  }
}

for (const [label, items] of Object.entries(summary)) {
  const means = {};
  for (const key of Object.keys(items[0])) {
    means[key] = items.reduce((sum, item) => sum + item[key], 0) / items.length;
  }
  console.log(JSON.stringify({ id: 'LJ mean', label, ...means }));
}
