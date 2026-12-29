// How far can a small change of arrival time take an already guided word?
// Test a single channel delay first, then a slowly varying clock. Fit on
// the same take. This is a diagnostic, not a test on unseen speech.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { refine } from '../examples/issue-230/refine.mjs';
import { correctDelay, matchWord } from '../examples/issue-230/delay.mjs';
import { relativeError } from './issue-230-levels.mjs';
import { boundaries } from './issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => decodeWav(readFileSync(`${data}/${name}.wav`));
const labels = boundaries();
const sampleRate = 16000;
for (const id of ['LJ001-0004', 'LJ001-0007']) {
  const { start, end } = labels[id].flat().find((w) => /^book\b/i.test(w.text));
  const raw = read(id);
  const reference = {
    samples: resample(raw.samples, raw.sampleRate, sampleRate).slice(
      start * 16,
      end * 16
    ),
    sampleRate,
  };
  const name = `${id}-book-0.19`;
  const input = read(`${name}-refine-64`);
  if (
    input.samples.length !== reference.samples.length ||
    input.sampleRate !== sampleRate ||
    input.samples.length > 8000
  ) {
    throw new Error('Unexpected input');
  }
  function measure(mode, audio, delays) {
    const { lsd, mcd, f0 } = compareRecordings(reference, audio);
    console.log(
      JSON.stringify({
        id,
        mode,
        error: relativeError(reference, audio),
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        delays,
      })
    );
  }
  measure('baseline', input);
  const dry = read(`${name}-0`);
  for (const { pass, audio } of refine(reference, dry, 64)) {
    if (![1, 8, 32, 48].includes(pass)) {
      continue;
    }
    const aligned = correctDelay(reference, audio);
    const rounds = 64 - pass;
    for (const step of refine(reference, aligned, rounds)) {
      if (step.pass === rounds) {
        measure(`at-${pass}`, step.audio);
      }
    }
  }
  for (const stride of [16, 8, 4]) {
    const audio = matchWord(reference, dry, stride);
    measure(`stride-${stride}`, audio, audio.clocks);
    if (stride === 8) {
      writeFileSync(
        `${out}/${name}-timed.wav`,
        encodeWav(audio.samples, sampleRate)
      );
    }
  }
  for (const slew of [0, 8]) {
    const aligned = correctDelay(reference, input, slew);
    const { delays } = aligned;
    measure(slew ? 'variable' : 'fixed', aligned, slew ? delays : delays[0]);
    if (!slew) {
      continue;
    }

    for (const { audio, pass } of refine(reference, aligned, 16)) {
      if ([1, 4, 16].includes(pass)) {
        measure(`refit-${pass}`, audio);
      }
    }
  }
}
