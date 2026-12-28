/** Turn a complete four-voice recovery run into an error table. Unlicense. */
import { readFileSync } from 'node:fs';
import { HEAD_PARAMETERS } from '../src/head-config.js';

const [, , file, revision] = process.argv;
if (!file || !/^[a-f0-9]{8,40}$/u.test(revision)) {
  throw new Error('Expected copy-voice-session.json and the measured commit');
}
const { synthetic } = JSON.parse(readFileSync(file, 'utf8'));
const names = ['male', 'female', 'child', 'custom male'];
const cases = names.map((id) => synthetic.find((row) => row.id === id));
const gates = { vocalTractLength: 3, pitch: 2, speechRate: 5 };
const format = (value) => String(Number(value.toPrecision(4)));
const measured = [];
const coverage = [];
let accurate = 0;
let covered = 0;

for (const { group, key, unit } of HEAD_PARAMETERS) {
  const pairs = [];
  for (const row of cases) {
    const first = row?.first?.[key];
    const last = row?.last?.[key];
    if (![first, last].every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error(`Missing absolute errors for ${key}`);
    }
    if (first || last) {
      pairs.push(`${format(first)} → ${format(last)}`);
    } else {
      pairs.push('0');
    }
    if (!Object.hasOwn(gates, key)) {
      continue;
    }
    const error = (last / row.truth[key]) * 100;
    const sd = row.uncertainty?.[key];
    if (!Number.isFinite(error) || !Number.isFinite(sd) || sd < 0) {
      throw new Error(`Missing truth or standard error for ${key}`);
    }
    const within = error <= gates[key];
    const includes = last <= 3 * sd;
    accurate += Number(within);
    covered += Number(includes);
    coverage.push(
      `| ${row.id} | ${key} | ${row.passes} | ${row.converged} | ${format(error)}% | ${gates[key]}% | ${format(last)} | ${format(3 * sd)} | ${includes ? 'yes' : 'no'} |`
    );
  }
  if (pairs.some((text) => text !== '0')) {
    measured.push(`| ${group} | ${key} | ${unit} | ${pairs.join(' | ')} |`);
  }
}

console.log(
  [
    '# Four synthetic speakers in a voice session',
    '',
    `Commit [${revision}](https://github.com/konard/voice-simulator/commit/${revision}). Each test uses the first 20 seconds of the same English passage, seed 1, minimal tier, JavaScript and 16 kHz. The custom speaker uses the male preset with a 17.8 cm tract, 100 Hz pitch and 0.85 speaking rate.`,
    '',
    '## Recovery criteria',
    '',
    `Of ${coverage.length} estimates, ${accurate} met the percentage limit and ${covered} were within three jackknife standard errors of the true value. Both comparisons use unrounded measurements. The final column checks the second criterion independently of the first.`,
    '',
    '| Speaker | Parameter | Passes | Converged | Error | Limit | Absolute error | Three standard errors | Covered |',
    '| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |',
    ...coverage,
    '',
    '## Absolute errors at the first and last voice events',
    '',
    `The table shows first → last in the [parameter units](../../src/head-config.js). The other ${HEAD_PARAMETERS.length - measured.length} of ${HEAD_PARAMETERS.length} parameters had zero error at both events for all speakers. A shared default can give zero error without the estimator recovering that parameter from sound.`,
    '',
    '| Group | Parameter | Unit | Male | Female | Child | Custom male |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
    ...measured,
    '',
    '## Reproduce',
    '',
    'The test saves its measurements before it checks the thresholds. Run the second command even when an assertion fails.',
    '',
    '```sh',
    "HEAVY_OUT=reports/session node --test --test-name-pattern='recovers known parameters' tests/heavy/copy-voice-session.test.js",
    `node experiments/issue-83-session-report.mjs reports/session/copy-voice-session.json ${revision}`,
    '```',
  ].join('\n')
);
