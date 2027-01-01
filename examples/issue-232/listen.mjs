// From the repository root. Supply a PR 231 checkout to rebuild the old
// renderer control, otherwise measure its archived WAV alongside new ones.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { relativeError } from '../../experiments/issue-230-levels.mjs';
import { decodeWav, encodeWav } from '../../src/audio/wav.js';
import { presetHeadConfig } from '../../src/head-config.js';
import { compareRecordings } from '../../src/metrics/compare.js';
import { synthesize } from '../../src/synthesize.js';
import { readArticulated } from '../issue-230/articulation.mjs';
import { loadVoice } from '../../src/voice-file.js';

const dir = 'dev/log/issues/232/pulls/235/listen';
const settings = {
  tier: 'wideband',
  engine: 'js',
  source: 'lf',
  lang: 'en',
  seed: 1,
};
const fish = 'The yellow fish swam across the lake.';
const venice =
  'A further development of the Roman letter took place at Venice.';
const presets = [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
  'animeSpark',
];
const fitted = loadVoice(
  readFileSync('examples/issue-232/calibration/LJ037-0171.json', 'utf8')
);
const wav = (id) => `${dir}/${id}.wav`;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
// The archived PR 231 control is valid only for the same expanded head.
// Running a fresh calibration can change both the overrides and the preset.
if (!process.argv[2]) {
  assert.equal(
    hash(JSON.stringify(fitted.head, Object.keys(fitted.head).sort())),
    'edfaa5bd18e3c9c714f85ff767adbcfa68fa433c0cef4c5e2cddc20f9eae5bc8',
    'Head mismatch. Supply a PR 231 checkout to render a matching control.'
  );
  assert.equal(
    hash(readFileSync(wav('venice-before'))),
    '2b0a2a3ab790802cb134f4f9dd1102e88396961bdac06987b31acf832d7ea17f',
    'Control mismatch. Supply a PR 231 checkout to rebuild it.'
  );
}

const physicsByTake = new Map([['venice-before', 'classic']]);
function render(id, text, head, run = synthesize) {
  const physics = physicsByTake.get(id) ?? 'continuous';
  physicsByTake.set(id, physics);
  const { samples, sampleRate } = run(text, { ...settings, physics, head });
  assert.equal(sampleRate, 16000);
  assert(samples.length > 0 && samples.length < sampleRate * 10);
  assert(samples.every(Number.isFinite));
  writeFileSync(wav(id), encodeWav(samples, sampleRate));
}

for (const preset of presets) {
  render(preset, fish, presetHeadConfig(preset, 0.5));
}
if (process.argv[2]) {
  const path = pathToFileURL(
    resolve(process.argv[2], 'src/synthesize.js')
  ).href;
  const before = await import(path);
  render('venice-before', venice, fitted.head, before.synthesize);
}
render('venice-stock', venice, presetHeadConfig(fitted.preset, 0.5));
render('venice-after', venice, fitted.head);

// The PR 231 reader uses its own profile and pooled phone envelopes.
// Compare the same new text without feeding in the target recording.
const profile = (name) =>
  JSON.parse(readFileSync(`examples/issue-230/${name}.json`, 'utf8'));
for (const [name, physics] of [
  ['venice-narrated-classic', 'classic'],
  ['venice-narrated', 'continuous'],
]) {
  physicsByTake.set(name, physics);
  const narration = readArticulated(
    venice,
    loadVoice(profile('reader')).head,
    profile('envelopes'),
    { narration: true, physics }
  );
  assert.equal(narration.sampleRate, 16000);
  assert(narration.samples.every(Number.isFinite));
  writeFileSync(wav(name), encodeWav(narration.samples, narration.sampleRate));
}

// Reference recordings enter only after synthesis. Measure the distributed
// integer PCM so the measurements include quantisation.
function compare(id, text, sha256, ids) {
  const bytes = readFileSync(wav(id));
  assert.equal(hash(bytes), sha256);
  const reference = decodeWav(bytes);
  const results = ids.map((name) => {
    const file = readFileSync(wav(name));
    const audio = decodeWav(file);
    const { lsd, mcd, f0 } = compareRecordings(reference, audio, {
      formants: false,
    });
    const values = {
      seconds: audio.samples.length / audio.sampleRate,
      lsd,
      mcd,
      pitchRmseCents: f0.rmseCents,
      relativeL2: relativeError(reference, audio),
    };
    assert(Object.values(values).every(Number.isFinite));
    const physics = physicsByTake.get(name);
    assert(physics);
    return { name, physics, sha256: hash(file), ...values };
  });
  assert.equal(new Set(results.map((x) => x.sha256)).size, ids.length);
  return {
    id,
    text,
    sha256,
    seconds: reference.samples.length / reference.sampleRate,
    results,
  };
}
const clips = [
  compare(
    'reference',
    fish,
    '1694ac9d385ab6836e0fdf9addd84f32645a1b4407bcc83aa1423a8babb19f3c',
    presets
  ),
  compare(
    'LJ001-0043',
    venice,
    'e954928069e0a2e648f7dcec4dd386c67ca53b2361f621906bc4e807444199f5',
    [
      'venice-before',
      'venice-after',
      'venice-stock',
      'venice-narrated-classic',
      'venice-narrated',
    ]
  ),
];
writeFileSync(
  `${dir}/metrics.json`,
  `${JSON.stringify({ settings, clips }, null, 2)}\n`
);
