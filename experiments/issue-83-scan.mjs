/** Compare fixed articulations with the three Dresden FEM peaks. Unlicense. */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_HEAD, planUtterance } from '../src/index.js';
import { sampleState, tractShape } from '../src/articulation/tract-shape.js';
import { tubeFormants, SPEED_OF_SOUND } from '../src/acoustics/transfer.js';
import { DVTD_SPEED_OF_SOUND } from '../src/geometry/dvtd.js';
import {
  fitAirway,
  readAirway,
} from '../examples/universal-app/src/viewer/airway.js';

const fixtures = new URL('../tests/fixtures/dvtd/', import.meta.url);
const { files } = JSON.parse(readFileSync(new URL('manifest.json', fixtures)));
function peaks({ areas, length }) {
  return tubeFormants(areas, (length * SPEED_OF_SOUND) / DVTD_SPEED_OF_SOUND, {
    count: 3,
    step: 2,
  }).map(Math.round);
}
function target(ipa) {
  if (ipa === 'ə') {
    return {};
  }
  const plan = planUtterance(ipa, { head: DEFAULT_HEAD });
  const vowel = plan.segments.find(({ kind }) => kind === 'vowel');
  return sampleState(plan, (vowel.start + vowel.end) / 2);
}
function percent(result, reference) {
  return (
    (reference.reduce(
      (sum, value, i) => sum + Math.abs(result[i] / value - 1),
      0
    ) *
      100) /
    reference.length
  );
}
for (const subject of ['s1', 's2']) {
  const data = files.filter(({ file }) => file.startsWith(subject));
  const neutral = data.find(({ file }) => file.includes('schwa'));
  const scan = readAirway(
    gunzipSync(readFileSync(new URL(neutral.file, fixtures)))
  );
  const fit = fitAirway(scan, DEFAULT_HEAD);
  const head = { ...DEFAULT_HEAD, ...fit.settings };
  console.log(
    subject,
    'RMSE (cm²)',
    fit.before,
    fit.error,
    'settings',
    fit.settings
  );
  for (const [name, ipa] of [
    ['schwa', 'ə'],
    ['tense-a', 'a'],
    ['tense-i', 'i'],
  ]) {
    const reference = data.find(({ file }) =>
      file.includes(name)
    ).femResonances;
    const state = target(ipa);
    const before = peaks(tractShape(state, DEFAULT_HEAD));
    const after = peaks(tractShape(state, head));
    console.log(
      subject,
      ipa,
      reference,
      before,
      after,
      percent(before, reference).toFixed(2),
      percent(after, reference).toFixed(2)
    );
  }
}
