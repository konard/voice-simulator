// Exercise the public API on real audio. Re-render without the gain track
// to hold recognition, timing, the seed and physical controls constant.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { copyRecording } from '../src/session/copy.js';
import { renderScore } from '../src/session/score.js';
import { relativeError } from './issue-230-levels.mjs';
const output = 'experiments/out/230';
mkdirSync(output, { recursive: true });
const data = 'dev/log/issues/230/pulls/231/data';
const apollo = process.argv.includes('--apollo');
const { samples, sampleRate } = decodeWav(
  readFileSync(apollo ? `${output}/apollo.wav` : `${data}/LJ037-0171.wav`)
);
const input = apollo ? samples : samples.slice(0, Math.floor(sampleRate * 1.5));
const reference = { samples: input, sampleRate };
const prefix = apollo
  ? 'apollo'
  : process.argv.includes('--known')
    ? 'known'
    : 'copy';
const copy = copyRecording(input, sampleRate, {
  voice: readFileSync('examples/issue-230/reader.json', 'utf8'),
  transcript: apollo
    ? readFileSync(`${data}/apollo.txt`, 'utf8')
    : prefix === 'known'
      ? 'The examination and test'
      : undefined,
  languages: ['en'],
  tier: 'wideband',
  engine: 'js',
  matchSpectrum: true,
  trace: (row) => console.log(JSON.stringify(row)),
});
const score = JSON.parse(JSON.stringify(copy.score));
console.log(JSON.stringify({ ipa: score.ipa }));
const replay = renderScore(score, { engine: 'js' });
if (!replay.samples.every((value, i) => value === copy.samples[i])) {
  throw new Error('Replay changed');
}
delete score.spectrum;
const plain = renderScore(score, { engine: 'js' });
for (const [label, audio] of [
  ['reference', reference],
  ['plain', plain],
  ['matched', copy],
]) {
  writeFileSync(
    `${output}/${prefix}-${label}.wav`,
    encodeWav(audio.samples, audio.sampleRate)
  );
  console.log(
    JSON.stringify({
      label,
      relativeError: relativeError(reference, audio),
      ...compareRecordings(reference, audio),
    })
  );
}
