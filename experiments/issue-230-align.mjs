import { readFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { useTranscript } from '../src/session/copy-transcript.js';
import { reduceBackground } from '../src/session/copy-spectrum.js';
const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
const voice = readFileSync('examples/issue-230/reader.json', 'utf8');
const rows = JSON.parse(readFileSync(`${data}/bookbot-fresh.json`));
for (const [id, path, text] of [
  ['known', `${data}/known-reference`, 'The examination and test'],
  [
    'modern',
    `${data}/LJ001-0002`,
    JSON.parse(readFileSync(`${data}/bookbot.json`))[1].text,
  ],
  ['apollo', `${out}/apollo`, readFileSync(`${data}/apollo.txt`, 'utf8')],
  ['fresh', `${data}/${rows[0].id}`, rows[0].text],
  ['yellow', `${out}/yellow`, 'The yellow fish swam across the lake.'],
  ['cleaner', `${out}/yellow`, 'The yellow fish swam across the lake.'],
]) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${path}.wav`));
  const input =
    id === 'cleaner' ? reduceBackground(samples, sampleRate, 400) : samples;
  const { recognition, warnings } = useTranscript(input, sampleRate, {
    voice,
    transcript: text,
    languages: ['en'],
  });
  console.log(
    JSON.stringify({
      id,
      warnings,
      segments: recognition.segments.map(({ ipa, start, end }) => [
        ipa,
        start,
        end,
      ]),
    })
  );
}
