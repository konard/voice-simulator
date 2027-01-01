// Learn one editable voice per reader. Only the first passage may change it.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  featureVector,
  fitVoice,
  vectorDistance,
} from '../src/analysis/voice-fit.js';
import { MATCH_TEXT } from '../src/analysis/voice-fit-calibration.js';
import { decodeWav } from '../src/audio/wav.js';
import { presetHeadConfig } from '../src/head-config.js';
import { synthesize } from '../src/synthesize.js';
import { loadVoice, saveVoice } from '../src/voice-file.js';
import { goldenRecordings } from '../tests/helpers/golden.js';

const previous = 'dev/log/issues/230/pulls/231/data';
const evidence = 'dev/log/issues/232/pulls/235/calibration';
const voices = 'examples/issue-232/calibration';
for (const directory of [evidence, voices]) {
  mkdirSync(directory, { recursive: true });
}

async function* references() {
  yield* goldenRecordings();
  for (const manifest of [
    'speech',
    'bookbot',
    'bookbot-held',
    'bookbot-fresh',
  ]) {
    const items = JSON.parse(readFileSync(`${previous}/${manifest}.json`));
    for (const { id } of items) {
      yield {
        id,
        speaker: { id: 'lj' },
        ...decodeWav(readFileSync(`${previous}/${id}.wav`)),
      };
    }
  }
}

function measure({ samples, sampleRate }) {
  const { features, state, parameters } = fitVoice(samples, sampleRate, {
    refine: false,
  });
  return { features, vector: featureVector(state), parameters };
}

function probe(head) {
  return measure(
    synthesize(MATCH_TEXT, {
      lang: 'en',
      sampleRate: 16000,
      solver: 'waveguide',
      engine: 'js',
      seed: 1,
      head,
    })
  );
}

const bank = [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
].map((preset) => {
  const head = presetHeadConfig(preset, 0.5);
  return { preset, head, ...probe(head) };
});
const distance = (target, test) => vectorDistance(target.vector, test.vector);
const cents = (target, test) =>
  Math.abs(1200 * Math.log2(test.features.f0 / target.features.f0));

function calibrate(target, id) {
  const nearest = bank.reduce((a, b) =>
    distance(target, a) <= distance(target, b) ? a : b
  );
  const candidates = [nearest];
  for (const strength of [0.5, 1]) {
    const head = { ...nearest.head };
    for (const [key, { source, value }] of Object.entries(target.parameters)) {
      if (source === 'statistics') {
        head[key] += strength * (value - head[key]);
      }
    }
    const voice = saveVoice({
      head,
      preset: nearest.preset,
      name: `Acoustic fit · ${id}`,
    });
    const decoded = loadVoice(JSON.stringify(voice));
    candidates.push({ voice, ...probe(decoded.head) });
  }
  const best = candidates.reduce((a, b) =>
    distance(target, a) <= distance(target, b) ? a : b
  );
  const voice =
    best.voice ?? saveVoice({ ...nearest, name: `Acoustic fit · ${id}` });
  const path = `${voices}/${id}.json`;
  writeFileSync(path, `${JSON.stringify(voice, null, 2)}\n`);
  assert.deepEqual(
    loadVoice(readFileSync(path, 'utf8')).head,
    loadVoice(voice).head
  );
  return { nearest, best, strength: candidates.indexOf(best) / 2 };
}

const fits = new Map();
const rows = [
  [
    'reader',
    'clip',
    'split',
    'base',
    'strength',
    'targetHz',
    'baseHz',
    'fitHz',
    'baseCents',
    'fitCents',
    'targetSpacingHz',
    'baseSpacingHz',
    'fitSpacingHz',
    'baseDistance',
    'fitDistance',
  ],
];
for await (const recording of references()) {
  const {
    id,
    speaker: { id: reader },
  } = recording;
  const target = measure(recording);
  const split = fits.has(reader) ? 'test' : 'train';
  if (split === 'train') {
    fits.set(reader, calibrate(target, id));
  }
  const { nearest, best, strength } = fits.get(reader);
  const metrics = [
    ...[target, nearest, best].map((x) => x.features.f0),
    cents(target, nearest),
    cents(target, best),
    ...[target, nearest, best].map((x) => x.features.formantSpacing),
    distance(target, nearest),
    distance(target, best),
  ];
  assert(metrics.every(Number.isFinite));
  rows.push([
    reader,
    id,
    split,
    nearest.preset,
    strength,
    ...metrics.map((n) => n.toFixed(3)),
  ]);
}
assert.equal(fits.size, 11);
assert.equal(rows.length, 36);
writeFileSync(
  `${evidence}/transfer.csv`,
  `${rows.map((row) => row.join(',')).join('\n')}\n`
);
