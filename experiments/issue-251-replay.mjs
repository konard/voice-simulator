// Re-score the January 1 copy measurements without rerunning synthesis.
// Usage from the repository root: node experiments/issue-251-replay.mjs
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COPY_TIERS } from '../scripts/copy-report.mjs';
import { loadManifest } from '../scripts/golden.mjs';
import { assertCopyResults } from '../scripts/check-app-copy.mjs';
import {
  copyFailures,
  improvedDistance,
} from '../tests/heavy/helpers/copy-gates.js';
import { voiceFitGates } from '../tests/heavy/helpers/voice-fit-report.js';

const archive = 'dev/log/issues/233/pulls/234/data/copy';
const read = (name) =>
  JSON.parse(gunzipSync(readFileSync(`${archive}/copy-${name}.json.gz`)));
const limits = JSON.parse(
  readFileSync('tests/heavy/copy-thresholds.json', 'utf8')
);
const app = read('app');
assertCopyResults(app);
console.log(
  'Chromium',
  app.map(({ rate, elapsed, longest }) => ({ rate, elapsed, longest }))
);

const { rows, commit } = read('synthesis');
const failures = copyFailures(
  rows,
  loadManifest().utterances,
  COPY_TIERS,
  limits
);
console.log(
  'Archived render',
  commit,
  failures.length,
  'misses of',
  rows.length
);
for (const tier of COPY_TIERS) {
  const counts = {};
  for (const row of failures.filter((item) => item.tier === tier)) {
    for (const metric of row.missed) {
      counts[metric] = (counts[metric] ?? 0) + 1;
    }
  }
  console.log(tier, counts);
}
const refinement = read('refinement').rows;
console.log(
  'Improved spectral distance',
  refinement.filter(({ refined, base }) => refined < base).length,
  'of',
  refinement.length
);
const gates = voiceFitGates(read('voice-fit'));
console.log(
  'Voice fit',
  gates.filter(({ passed }) => passed).length,
  'of',
  gates.length
);
const session = read('voice-session');
for (const { id, last, uncertainty } of session.synthetic) {
  for (const key of ['pitch', 'speechRate', 'vocalTractLength']) {
    const sigma = last[key] / uncertainty[key];
    if (!(sigma <= 3)) {
      console.log('Uncovered', id, key, sigma, 'SD');
    }
  }
}
for (const { id, distances } of session.golden) {
  if (!improvedDistance(distances)) {
    console.log('Golden miss', id, distances);
  }
}
