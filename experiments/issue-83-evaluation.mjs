#!/usr/bin/env node
/** Companion measurements executed from the pinned main working directory. Unlicense. */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    mode: { type: 'string' },
    out: { type: 'string', default: 'reports/heavy' },
    runner: { type: 'string' },
    core: { type: 'string' },
    tiers: { type: 'string' },
  },
});
const root = process.cwd();
const out = resolve(values.out);
const fromMain = (file) => import(pathToFileURL(join(root, file)).href);
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const cpu = cpus()[0]?.model;
const runner = values.runner;
const script = 'node experiments/issue-83-evaluation.mjs';
const write = (name, data) =>
  writeFileSync(
    join(out, `${name}.json`),
    `${JSON.stringify(data, null, 2)}\n`
  );
mkdirSync(out, { recursive: true });

const modes = [
  'quality',
  'speakers',
  'speed-start',
  'speed-finish',
  'recognition-golden',
  'recognition-8khz',
];
if (!modes.includes(values.mode)) {
  throw new Error(`Choose a mode: ${modes.join(', ')}`);
}

if (values.mode === 'speed-start') {
  const { benchmarkDevice } = await fromMain('src/index.js');
  const result = await benchmarkDevice();
  write('device-benchmark', {
    commit,
    cpu,
    runner,
    engine: result.engine,
    cpuSeconds: result.cpuSeconds,
    longestSlice: result.longestSlice,
    command: `${script} --mode speed-start`,
  });
  const core = Number(values.core);
  if (!Number.isSafeInteger(core) || core < 0) {
    throw new Error('Pass the core to pin Chromium to with --core');
  }
  execFileSync('npm', ['run', 'example:web:build'], { stdio: 'inherit' });
  execFileSync(
    'taskset',
    [
      '-c',
      String(core),
      process.execPath,
      '--max-old-space-size=192',
      'scripts/check-app-lowest.mjs',
      '--skip-build',
      '--core',
      String(core),
      '--out',
      out,
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, UV_THREADPOOL_SIZE: '1' },
    }
  );
  const app = JSON.parse(
    readFileSync(join(out, 'lowest-settings.json'), 'utf8')
  );
  write('app-evaluation', { ...app, runner });
} else if (values.mode === 'speed-finish') {
  const file = join(out, 'performance-tiers.json');
  const run = JSON.parse(readFileSync(file, 'utf8'));
  write('performance-tiers', {
    ...run,
    commit,
    runner,
    command: 'node scripts/run-heavy.mjs --suite performance',
  });
} else if (values.mode === 'quality') {
  const { AUDIO_TIERS } = await fromMain('src/index.js');
  const tiers = values.tiers ?? AUDIO_TIERS.map(({ name }) => name).join(',');
  // Collect the larger result schema while importing the engine and golden
  // inputs from the untouched evaluation checkout.
  const report = join(
    root,
    'scripts',
    `.evaluation-quality-${process.pid}.mjs`
  );
  copyFileSync(
    new globalThis.URL('../scripts/quality-report.mjs', import.meta.url),
    report
  );
  const args = [
    '--tiers',
    tiers,
    '--baseline',
    'docs/reports/baseline-quality.json',
    '--detailed',
    '--out',
    out,
  ];
  try {
    const { main } = await import(pathToFileURL(report).href);
    main(args);
  } finally {
    unlinkSync(report);
  }
  const raw = JSON.parse(
    readFileSync(join(out, 'baseline-quality.json'), 'utf8')
  );
  write('quality-evaluation', {
    ...raw,
    cpu,
    command: `${script} --mode quality --tiers ${tiers} (node scripts/quality-report.mjs ${args.slice(0, -1).join(' ')} reports/heavy)`,
  });
} else if (values.mode === 'speakers') {
  const { measureSpeakers } = await import('./issue-83-speakers.mjs');
  const api = await fromMain('src/index.js');
  const { sampleState } = await fromMain('src/articulation/tract-shape.js');
  const { loadGolden } = await fromMain('tests/helpers/golden.js');
  write('speakers', {
    commit,
    cpu,
    seed: 1,
    command: `${script} --mode speakers`,
    ...measureSpeakers(api, sampleState, loadGolden()),
  });
} else if (values.mode === 'recognition-golden') {
  const { measureGolden } = await import('./issue-83-recognition.mjs');
  const api = await fromMain('src/index.js');
  const { loadGolden } = await fromMain('tests/helpers/golden.js');
  write('recognition-golden', {
    commit,
    cpu,
    command: `${script} --mode recognition-golden`,
    ...measureGolden(api, loadGolden()),
  });
} else {
  const api = await fromMain('src/index.js');
  const {
    BENCHMARK,
    benchmarkRecordings,
    fetchBenchmarkSource,
    prepareReference,
    scoreUtterance,
  } = await fromMain('tests/heavy/helpers/benchmark.js');
  const { ERROR_METRICS } = await fromMain(
    'tests/heavy/helpers/benchmark-baseline.js'
  );
  const sets = {};
  const skipped = [];
  for (const set of BENCHMARK.sets) {
    const source = await fetchBenchmarkSource(set.id, { limit: set.rows });
    if (!source.source) {
      skipped.push({ id: set.id, reason: source.reason });
      continue;
    }
    const sums = Object.fromEntries(
      ERROR_METRICS.map((key) => [key, { errors: 0, length: 0 }])
    );
    let utterances = 0;
    let unscored = 0;
    let audioSeconds = 0;
    let languageRight = 0;
    let recognitionSeconds = 0;
    for await (const row of benchmarkRecordings({ set, limit: set.rows })) {
      const reference = prepareReference(row, set.language);
      if (!reference) {
        unscored++;
        continue;
      }
      const samples = api.resample(row.samples, row.sampleRate, 8000);
      let recognized;
      const started = performance.now();
      try {
        recognized = api.recognize(samples, 8000, { level: 'low' });
      } catch (error) {
        if (
          !(error instanceof api.RecognitionError) ||
          !['empty', 'too-noisy'].includes(error.code)
        ) {
          throw error;
        }
        recognized = {};
      } finally {
        recognitionSeconds += (performance.now() - started) / 1000;
      }
      const score = scoreUtterance(row, recognized, set.language, {
        reference,
      });
      for (const key of ERROR_METRICS) {
        sums[key].errors += score[key]?.errors ?? 0;
        sums[key].length += score[key]?.length ?? 0;
      }
      utterances++;
      audioSeconds += samples.length / 8000;
      languageRight += Number(score.languageRight);
    }
    const rates = Object.fromEntries(
      Object.entries(sums).map(([key, { errors, length }]) => [
        key,
        length ? errors / length : null,
      ])
    );
    sets[set.id] = {
      '8 kHz (low)': {
        sampleRate: 8000,
        lang: set.language,
        totals: { skipped: unscored, audioSeconds },
        rates: {
          ...rates,
          utterances,
          languageRight: utterances ? languageRight / utterances : null,
          rtf: audioSeconds ? recognitionSeconds / audioSeconds : null,
        },
      },
    };
    write('recognition-8khz', {
      commit,
      cpu,
      sets,
      skipped,
      command: `${script} --mode recognition-8khz`,
    });
  }
}
