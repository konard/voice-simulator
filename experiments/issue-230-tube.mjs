// Compare the same pulse budget with and without the tract reflections.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { reduceBackground } from '../src/session/copy-spectrum.js';
import { fitTube, renderTube } from '../examples/issue-230/tube.mjs';
import { relativeError } from './issue-230-levels.mjs';
import { narratorPassages } from './issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => decodeWav(readFileSync(`${data}/${name}.wav`));
function compare(name, input, reference = input, skip = 0) {
  const result = { name };
  for (const limit of [4, 5]) {
    for (const straight of [false, true]) {
      const score = fitTube(input, { straight, limit });
      const replay = (controls) => {
        const { samples, sampleRate } = renderTube(controls);
        return encodeWav(samples, sampleRate);
      };
      const wav = replay(JSON.parse(JSON.stringify(score)));
      assert.deepEqual(wav, replay(score));
      const { samples, sampleRate } = decodeWav(wav);
      if (!straight) {
        writeFileSync(`${out}/${name}-tube${limit === 4 ? '' : '-5'}.wav`, wav);
      }
      result[(straight ? 'straight' : 'estimated') + limit] = {
        error: relativeError(reference, {
          samples: samples.slice(skip),
          sampleRate,
        }),
        samples: samples.length,
        pulses: score.pulses.length / 2,
        reflections: 15 * score.rows.length,
      };
    }
  }
  console.log(JSON.stringify(result));
}
const transfer = process.argv.includes('--transfer');
for (const id of transfer ? [] : ['LJ001-0004', 'LJ001-0007']) {
  const word = `${id}-book-0.19`;
  const reference = read(`${word}-reference`);
  compare(word, reference);
  const { samples, sampleRate } = read(`${id}-wind`);
  const filtered = reduceBackground(samples, sampleRate, 400);
  compare(`${id}-wind`, { samples: filtered, sampleRate }, reference, 6400);
}
for (const [id] of narratorPassages(transfer)) {
  compare(id, read(id));
}
