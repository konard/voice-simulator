import { loadVoice } from '../src/voice-file.js';
import { report, relativeError } from './issue-230-levels.mjs';
// Small, repeatable one-speaker analysis. The second recording is never fitted.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { presetHeadConfig } from '../src/head-config.js';
import { synthesize } from '../src/synthesize.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { fitVoice } from '../src/analysis/voice-fit.js';

const path = 'dev/log/issues/230/pulls/231/data';
const output = 'experiments/out/230';
const rows = JSON.parse(readFileSync(`${path}/speech.json`));
mkdirSync(output, { recursive: true });
const reader = presetHeadConfig('female');
const tuned = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
).head;
let fit;
for (const { id, text, role } of rows) {
  const reference = decodeWav(readFileSync(`${path}/${id}.wav`));
  console.log(JSON.stringify({ id, role, ...report(reference) }));
  if (!fit) {
    fit = fitVoice(reference.samples, reference.sampleRate, {
      transcript: text,
      language: 'en',
      refine: false,
      initialHead: reader,
    });
    console.log(
      JSON.stringify({
        fitted: Object.fromEntries(
          Object.entries(fit.head).filter(([k, v]) => reader[k] !== v)
        ),
      })
    );
  }
  for (const [label, head] of [
    ['base', reader],
    ['fit', fit.head],
    ['tuned', tuned],
  ]) {
    const audio = synthesize(text, {
      lang: 'en',
      tier: 'wideband',
      head,
      engine: 'js',
    });
    writeFileSync(
      `${output}/${id}-${label}.wav`,
      encodeWav(audio.samples, audio.sampleRate)
    );
    console.log(
      JSON.stringify({
        id,
        label,
        relativeError: relativeError(reference, audio),
        ipa: audio.ipa,
        ...report(audio),
        ...compareRecordings(reference, audio),
      })
    );
  }
}
for (const [id, text, head] of [
  [
    'Apollo',
    'It would once again carry a boilerplate Apollo Command and Service Module.',
    tuned,
  ],
  ['yellow', 'The yellow fish swam across the lake.', presetHeadConfig('male')],
]) {
  const audio = synthesize(text, {
    lang: 'en',
    tier: 'wideband',
    head,
    engine: 'js',
  });
  writeFileSync(
    `${output}/${id}-simulated.wav`,
    encodeWav(audio.samples, audio.sampleRate)
  );
  const metrics = { id, text, ipa: audio.ipa, ...report(audio) };
  {
    const recording = decodeWav(
      readFileSync(`${output}/${id.toLowerCase()}.wav`)
    );
    Object.assign(
      metrics,
      { relativeError: relativeError(recording, audio) },
      compareRecordings(recording, audio)
    );
  }
  console.log(JSON.stringify(metrics));
}
