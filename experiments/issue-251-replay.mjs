// Re-score copy measurements without rerunning synthesis.
// Usage: node experiments/issue-251-replay.mjs [downloaded artifact folder]
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COPY_TIERS } from '../scripts/copy-report.mjs';
import { loadManifest } from '../scripts/golden.mjs';
import { assertCopyResults } from '../scripts/check-app-copy.mjs';
import {
  copyFailures,
  improvedDistance,
  meetsRefinementLimit,
  refinementSummary,
} from '../tests/heavy/helpers/copy-gates.js';
import {
  tractCoverage,
  voiceFitGates,
} from '../tests/heavy/helpers/voice-fit-report.js';

const archive = process.argv[2] ?? 'dev/log/issues/233/pulls/234/data/copy';
function read(name) {
  const path = `${archive}/copy-${name}.json`;
  return JSON.parse(
    existsSync(path)
      ? readFileSync(path)
      : gunzipSync(readFileSync(`${path}.gz`))
  );
}
const limits = JSON.parse(
  readFileSync('tests/heavy/copy-thresholds.json', 'utf8')
);
const { rows, commit, engine } = read('synthesis');
const failures = copyFailures(
  rows,
  loadManifest().utterances,
  COPY_TIERS,
  limits
);
console.log(
  'Archived render',
  commit,
  engine,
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
const refinement = refinementSummary(read('refinement').rows);
console.log(
  'Improved spectral distance',
  refinement,
  'passed',
  meetsRefinementLimit(refinement, limits.refinementMissRate)
);
const gates = voiceFitGates(read('voice-fit'));
console.log(
  'Voice fit',
  gates.filter(({ passed }) => passed).length,
  'of',
  gates.length
);
const session = read('voice-session');
console.log(
  'Speaker changes',
  session.speakerChange.changes,
  'Telephone',
  session.realtime
);
const thresholds = { pitch: 0.02, speechRate: 0.05, vocalTractLength: 0.03 };
for (const { id, last, uncertainty, truth } of session.synthetic) {
  for (const [key, threshold] of Object.entries(thresholds)) {
    const value = last?.[key];
    const sd = uncertainty?.[key];
    if (
      !(Number.isFinite(value) && value >= 0 && value <= threshold * truth[key])
    ) {
      console.log(
        'Recovery miss',
        id,
        key,
        value / truth[key],
        'limit',
        threshold
      );
    }
    if (!tractCoverage({ value, sd }, 0)) {
      console.log('Uncovered', id, key, { value, sd, sigma: value / sd });
    }
  }
}
for (const { id, distances } of session.golden) {
  if (!improvedDistance(distances)) {
    console.log(
      'Golden miss',
      id,
      distances,
      'reduction',
      1 - distances.at(-1) / distances[0]
    );
  }
}
// A workspace failure can abort the browser run before its JSON is saved.
if (
  ['json', 'json.gz'].some((suffix) =>
    existsSync(`${archive}/copy-app.${suffix}`)
  )
) {
  const app = read('app');
  assertCopyResults(app);
  console.log(
    'Chromium',
    app.map(({ rate, elapsed, longest }) => ({ rate, elapsed, longest }))
  );
} else {
  console.error(
    'Missing copy-app.json. Both Chromium rates remain unverified.'
  );
  process.exitCode = 1;
}
