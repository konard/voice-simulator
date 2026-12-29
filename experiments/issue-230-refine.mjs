// Keep the simulated source and phase. After each round measure the
// remaining magnitude error, including the loss from re-windowing.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { refine } from '../examples/issue-230/refine.mjs';
import { compareRecordings } from '../src/metrics/compare.js';
import { relativeError } from './issue-230-levels.mjs';
import { boundaries } from './issue-230-boundaries.mjs';
const dir = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (file) => decodeWav(readFileSync(`${dir}/${file}.wav`));
const labels = boundaries();
const sampleRate = 16000;
for (const id of ['LJ001-0004', 'LJ001-0007']) {
  const { start, end } = labels[id].flat().find((w) => /^book\b/i.test(w.text));
  const input = read(id);
  const reference = {
    samples: resample(input.samples, input.sampleRate, sampleRate).slice(
      start * 16,
      end * 16
    ),
    sampleRate,
  };
  for (const solver of ['guide', '0.19']) {
    const name = `${id}-book-${solver}`;
    measure(name, reference, read(`${name}-0`), 64);
  }
}

measure('known', read('known-reference'), read('known-plain'));
measure('modern', read('LJ001-0002'), read('LJ001-0002-plain'));
measure(
  'apollo',
  decodeWav(readFileSync(`${out}/apollo.wav`)),
  read('apollo-plain')
);

function measure(name, reference, original, rounds = 16) {
  for (const { pass, audio } of refine(reference, original, rounds)) {
    if (![2, 4, 8, 16, 32, 64].includes(pass)) {
      continue;
    }
    const { lsd, mcd, f0 } = compareRecordings(reference, audio);
    console.log(
      JSON.stringify({
        name,
        pass,
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        error: relativeError(reference, audio),
      })
    );
    writeFileSync(
      `${out}/${name}-refine-${pass}.wav`,
      encodeWav(audio.samples, audio.sampleRate)
    );
  }
}
