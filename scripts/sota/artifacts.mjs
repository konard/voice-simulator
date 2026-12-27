/** Identify the input files from each measured run. Unlicense. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SOURCES = {
  'quality-evaluation': 'quality',
  'copy-synthesis': 'copy',
  'copy-voice-fit': 'copy',
  'copy-voice-session': 'copy',
  'copy-refinement': 'copy',
  speakers: 'speakers',
  'recognition-benchmark': 'recognition',
  'recognition-golden': 'recognitionGolden',
  'recognition-8khz': 'recognitionNarrow',
  'lowest-settings': 'lowest',
  roundtrip: 'all',
  'performance-tiers': 'performance',
  'app-evaluation': 'app',
  'device-benchmark': 'device',
};

/**
 * A fresh measurement can carry its own revision. Older detail reports
 * lack that field. Only an exact match with the published input can give
 * them a revision, and an explicit conflicting revision always wins.
 */
export function heavyInputs(folder, { commit, artifacts, runs }) {
  const verified = {};
  function read(name) {
    const path = join(folder, `${name}.json`);
    if (!existsSync(path)) {
      return undefined;
    }
    const bytes = readFileSync(path);
    const input = JSON.parse(bytes.toString('utf8'));
    const expected = artifacts?.files?.[name];
    const run = runs?.[expected?.suite];
    if (
      expected &&
      artifacts.commit === commit &&
      Number.isSafeInteger(run) &&
      (input.commit ?? input.generated?.commit ?? commit) === commit &&
      createHash('sha256').update(bytes).digest('hex') === expected.sha256
    ) {
      verified[name] = { run, sha256: expected.sha256 };
    }
    return input;
  }
  return { read, verified };
}
