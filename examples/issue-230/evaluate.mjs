// Compare the same ten full passages with the text-only reader in both tests.
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TEST_DIR, buildStimuli } from '../../scripts/listening-test.mjs';
import { ABX_MAX, pair } from '../../scripts/sota/goals.mjs';
import {
  MIN_LISTENERS,
  analyzeStudy,
  pilotSize,
  screenedStudy,
} from '../../scripts/sota/listening.mjs';
import { boundaries } from '../../experiments/issue-230-boundaries.mjs';
import { identityStudy } from './audition.mjs';

export function readerStudy(type) {
  const sentences = Object.entries(boundaries())
    // Keep the ten-passage study fixed when adding a fresh test.
    .filter(([id]) => id.startsWith('LJ') && id !== 'LJ001-0009')
    .map(([id, lines]) => ({
      id: id.toLowerCase(),
      type,
      lang: 'en',
      text: lines
        .flat()
        .map((w) => w.text)
        .join(' '),
      reference: `${id}.wav`,
      extra: { layers: `${id}-fitted.wav` },
    }));
  return {
    id: `issue-230-layers-${type}-en`,
    dir: 'dev/log/issues/230/pulls/231/data',
    title: 'English speech comparison',
    instructions: `Please use headphones in a quiet room and enter your native language. ${
      type === 'abx'
        ? 'In each trial listen to A, B and X. Decide whether X matches A or B.'
        : 'In each trial listen to the reference, then rate how natural each voice sounds.'
    }`,
    sentences,
  };
}

// Validate even excluded responses and catch repeated IDs across stages.
// Screen for native English explicitly because these are local study IDs.
export function assess(study, pilot, results) {
  const { id } = study;
  screenedStudy(id, [study], [...pilot, ...results]);
  const eligible = ([, response]) =>
    response.nativeLanguage === 'en' &&
    response.trials.every((t) =>
      Object.values(t.plays).every((count) => count > 0)
    );
  const { kept, analysis } = screenedStudy(id, [study], pilot.filter(eligible));
  const ready = kept.length >= 3;
  let minimum = MIN_LISTENERS;
  if (ready) {
    for (const { a, b } of analysis.mushra.pairs) {
      const differences = kept.map(
        ({ trials }) =>
          trials.reduce((sum, t) => sum + t.ratings[a] - t.ratings[b], 0) /
          trials.length
      );
      minimum = Math.max(minimum, pilotSize(differences).minimum);
    }
  }
  const report = analyzeStudy(id, [study], results.filter(eligible), minimum);
  const counts = {
    id,
    pilot: kept.length,
    received: results.length,
    eligible: report.eligible,
    listeners: report.listeners,
    minimum,
  };
  if (study.trials?.[0].rating === 'speaker') {
    // A rating in points cannot certify a percentage of waveform agreement.
    return {
      ...counts,
      ratings: report.mushra.conditions,
      statistic: pair(report, 'reference', 'narrated') ?? null,
      meetsCriterion: null,
    };
  }
  const delta = pair(report, 'reference', 'layers');
  const statistic = report.abx?.all ?? delta;
  return {
    ...counts,
    statistic,
    listenerInterval: report.abx?.listeners,
    meetsCriterion:
      !ready || report.underpowered
        ? null
        : report.abx
          ? statistic.total === report.listeners * 10 &&
            statistic.high <= ABX_MAX
          : delta.low <= 0 && delta.high >= 0,
  };
}

function responses(dir) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith('.json'))
        .sort()
        .map((file) => [
          file,
          JSON.parse(readFileSync(join(dir, file), 'utf8')),
        ])
    : [];
}

function run(folder) {
  for (const type of ['abx', 'mushra']) {
    const study = readerStudy(type);
    if (!folder) {
      const dir = join('experiments/out/230', type);
      const config = buildStimuli(study, dir, (line) => {
        if (line.startsWith('warning')) {
          throw new Error(line);
        }
      });
      for (const file of ['index.html', 'app.js', 'styles.css']) {
        copyFileSync(join(TEST_DIR, file), join(dir, file));
      }
      console.log(dir, config.trials.length, 'trials');
    }
    printReport(study, type, folder);
  }
}

function printReport(study, type, folder) {
  const load = (phase) => (folder ? responses(join(folder, type, phase)) : []);
  console.log(
    JSON.stringify(assess(study, load('pilot'), load('results')), null, 2)
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv[2] === '--identity') {
    printReport(identityStudy(), 'identity', process.argv[3]);
  } else {
    run(process.argv[2]);
  }
}
