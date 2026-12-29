// Compare planned gestures with aligned performance durations. Stop
// releases stay intact when the articulation plan is retimed.
import { readFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { loadVoice } from '../src/voice-file.js';
import { prepareUtterance } from '../src/synthesize.js';
import { useTranscript } from '../src/session/copy-transcript.js';
import { groupPhones } from '../src/session/warp.js';
import { sourceSettings } from '../examples/issue-230/resonances.mjs';
import { timingClass } from '../examples/issue-230/layers.mjs';
const data = 'dev/log/issues/230/pulls/231/data';
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const voice = { ...head, ...sourceSettings };
const rows = [...read('speech'), ...read('bookbot')];
const classes = new Map();
const length = (phone) => phone.end - phone.start;
for (const { id, text } of rows) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${data}/${id}.wav`));
  const { transcriptPlan: aligned } = useTranscript(samples, sampleRate, {
    voice,
    transcript: text,
    languages: ['en'],
  });
  const { plan } = prepareUtterance(text, {
    head: voice,
    lang: 'en',
    tier: 'wideband',
  });
  const measured = groupPhones(aligned.segments);
  const planned = groupPhones(plan.segments);
  if (measured.length !== planned.length) {
    throw new Error(id);
  }
  console.log(
    JSON.stringify({
      id,
      observed: aligned.duration,
      planned: plan.duration,
      phones: planned.map((phone, i) => {
        const { token } = phone;
        if (token.base !== measured[i].token.base) {
          throw new Error(id);
        }
        const kind = timingClass(token);
        const ratio = length(measured[i]) / length(phone);
        if (!classes.has(kind)) {
          classes.set(kind, []);
        }
        classes.get(kind).push(ratio);
        return [token.base, kind, length(phone), ratio];
      }),
    })
  );
}
for (const [kind, values] of classes) {
  const n = values.length;
  const mean = values.reduce((a, b) => a + Math.max(0.6, Math.min(1.4, b)), 0);
  const factor = (mean + 10) / (n + 10);
  console.log(
    JSON.stringify({ kind, n, factor: Math.round(factor * 100) / 100 })
  );
}
