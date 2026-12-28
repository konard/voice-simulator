// Check every complete narrator recording with the same settings. No
// word boundaries, selected intervals or per-clip parameters enter the fit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { copyRecording } from '../src/session/copy.js';
import { renderScore } from '../src/session/score.js';
import { boundaries } from './issue-230-boundaries.mjs';
import { relativeError } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const voice = readFileSync('examples/issue-230/reader.json', 'utf8');
const pcm = ({ samples, sampleRate }) => encodeWav(samples, sampleRate);
function measure(id, lines, tier) {
  const reference = decodeWav(readFileSync(`${data}/${id}.wav`));
  const transcript = lines
    .flat()
    .map(({ text }) => text)
    .join(' ');
  const result = copyRecording(reference.samples, reference.sampleRate, {
    transcript,
    voice,
    languages: ['en'],
    tier,
    engine: 'js',
    matchPaths: true,
  });
  const score = JSON.parse(JSON.stringify(result.score));
  const dry = renderScore({ ...score, paths: undefined }, { engine: 'js' });
  const replay = renderScore(score, { engine: 'js' });
  const guided = pcm(replay);
  assert.deepEqual(pcm(result), guided);
  const error = (wav) => relativeError(reference, decodeWav(wav));
  return {
    id,
    tier,
    rate: replay.sampleRate,
    samples: replay.samples.length,
    dry: error(pcm(dry)),
    guided: error(guided),
    warnings: result.metrics.warnings,
  };
}
const clips = Object.entries(boundaries()).filter(([id]) =>
  id.startsWith('LJ')
);
for (const tier of ['wideband', 'telephone']) {
  for (const [id, lines] of clips) {
    console.log(JSON.stringify(measure(id, lines, tier)));
  }
}
