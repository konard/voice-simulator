// Evaluate archived pressure renders and fresh CLI scores. Measure the
// actual PCM in each download against the full, ungated signal.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { fitPaths, applyPaths, gatePauses } from '../src/session/copy-paths.js';
import { renderScore } from '../src/session/score.js';
import { boundaries } from './issue-230-boundaries.mjs';
import { relativeError } from './issue-230-levels.mjs';
const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name, dir = data) =>
  decodeWav(readFileSync(`${dir}/${name}.wav`));
const labels = boundaries();
const sampleRate = 16000;
function save(name, samples) {
  const wav = encodeWav(samples, sampleRate);
  writeFileSync(`${out}/${name}.wav`, wav);
  return decodeWav(wav);
}
function measure(base, reference, modes) {
  for (const [mode, test] of Object.entries(modes)) {
    const { lsd, mcd, f0 } = compareRecordings(reference, test);
    console.log(
      JSON.stringify({
        base,
        mode,
        lsd,
        mcd,
        cents: f0.rmseCents,
        vde: f0.vde,
        error: relativeError(reference, test),
      })
    );
  }
}
function check(base, samples, dry, controls = undefined) {
  const reference = { samples, sampleRate };
  const paths = JSON.parse(
    JSON.stringify(controls ?? fitPaths(reference, dry))
  );
  const fit = applyPaths(dry.samples, sampleRate, paths);
  if (controls) {
    const cli = readFileSync(`${out}/${base}-paths.wav`);
    assert.ok(cli.equals(encodeWav(fit, sampleRate)));
    assert.ok(cli.equals(readFileSync(`${out}/${base}-replay.wav`)));
    save(`${base}-plain`, dry.samples);
  }
  const guided = save(`${base}-paths`, fit);
  const gated = { samples: gatePauses(samples, sampleRate), sampleRate };
  measure(base, reference, { dry, gated, guided });
  if (base.includes('book')) {
    save(`${base}-reference`, samples);
    const reversed = { samples: dry.samples.slice().reverse(), sampleRate };
    // Can a re-fit to an implausible excitation also approximate the word?
    const refit = fitPaths(reference, reversed);
    const wrong = applyPaths(reversed.samples, sampleRate, paths);
    const fitted = applyPaths(reversed.samples, sampleRate, refit);
    const silent = applyPaths(
      new Float32Array(dry.samples.length),
      sampleRate,
      paths
    );
    assert.ok(silent.every((x) => x === 0));
    measure(base, reference, {
      wrong: { samples: wrong, sampleRate },
      refit: { samples: fitted, sampleRate },
    });
  }
}
for (const id of ['LJ001-0004', 'LJ001-0007']) {
  const { start, end } = labels[id].flat().find((w) => /^book\b/i.test(w.text));
  const raw = read(id);
  const samples = resample(raw.samples, raw.sampleRate, sampleRate).slice(
    start * 16,
    end * 16
  );
  const base = `${id}-book-0.19`;
  check(base, samples, read(`${base}-0`));
}
for (const [base, file] of [
  ['known', 'known-reference'],
  ['LJ001-0002', 'LJ001-0002'],
  ['apollo', 'apollo'],
]) {
  const input = read(file, base === 'apollo' ? out : data);
  check(
    base,
    resample(input.samples, input.sampleRate, sampleRate),
    read(`${base}-plain`)
  );
}
for (const base of ['LJ001-0009', 'yellow']) {
  const reference = read(base, base === 'yellow' ? out : data);
  measure(base, reference, {
    text: read(`${base}-fitted`),
    articulated: read(`${base}-articulated`),
  });
  const score = JSON.parse(readFileSync(`${out}/${base}-paths.json`));
  const dry = renderScore({ ...score, paths: undefined }, { engine: 'js' });
  check(
    base,
    resample(reference.samples, reference.sampleRate, sampleRate),
    dry,
    score.paths
  );
}
