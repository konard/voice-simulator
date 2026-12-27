/** Compare complete, same-runner measurements from the manual performance jobs. Unlicense. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { table } from '../scripts/sota/parts.mjs';
import { AUDIO_TIERS } from '../src/perf/lod.js';

const repository = 'https://github.com/konard/voice-simulator';

function readRun(directory) {
  const read = (name) =>
    JSON.parse(readFileSync(join(directory, `${name}.json`), 'utf8'));
  return {
    performance: read('performance-tiers'),
    app: read('app-evaluation'),
    device: read('device-benchmark'),
  };
}

function seconds(value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Missing or invalid measurement');
  }
  return value.toFixed(5);
}

function deviceRows({ performance, app, device }, commit, text) {
  const { runner, machine, rows } = performance;
  if (
    !/^[0-9]+-[0-9]+$/u.test(runner) ||
    !machine.cpu ||
    !machine.arch ||
    !app.pinned ||
    performance.text !== text ||
    performance.commit !== commit ||
    [app, device].some(
      (item) =>
        item.commit !== commit ||
        item.cpu !== machine.cpu ||
        item.runner !== runner
    )
  ) {
    throw new Error(
      'Use a single commit and phrase, with all three reports from each runner'
    );
  }
  const metrics = app.runs.app.js.metrics;
  const run = `[${runner}](${repository}/actions/runs/${runner.split('-')[0]})`;
  const startup = [
    machine.arch,
    machine.cpu,
    machine.cores,
    machine.runtime,
    run,
    ...[
      metrics.firstSound,
      metrics.coldFirstSound,
      device.cpuSeconds,
      device.longestSlice,
    ].map(seconds),
  ];
  const tiers = AUDIO_TIERS.map(({ name, solver, sampleRate }) => {
    const rtf = (engine) => {
      const found = rows.filter(
        (row) =>
          row.task === 'synthesis' && row.engine === engine && row.tier === name
      );
      if (
        found.length !== 1 ||
        found[0].solver !== solver ||
        found[0].sampleRate !== sampleRate
      ) {
        throw new Error(`Expected one matching ${name} ${engine} result`);
      }
      return seconds(found[0].rtf);
    };
    return [rtf('js'), rtf('rust'), solver === 'fdtd3d' ? rtf('rust-mt') : '—'];
  });
  return { startup, tiers, arch: machine.arch };
}

export function speedReport(runs) {
  const { commit, text } = runs[0]?.performance ?? {};
  if (!/^[a-f0-9]{40}$/u.test(commit) || !text) {
    throw new Error('Missing evaluation commit or phrase');
  }
  const data = runs.map((run) => deviceRows(run, commit, text));
  if (
    data.length < 2 ||
    new Set(data.map((row) => row.arch)).size !== data.length
  ) {
    throw new Error(
      'Supply one complete run for each of at least two architectures'
    );
  }
  return [
    '# Synthesis and startup by runner architecture',
    `Commit [${commit.slice(0, 8)}](${repository}/commit/${commit}). The manual Heavy checks workflow ran \`suite=performance\` with \`evaluation=true\` on each architecture. Each row uses one job for all ten tiers, the app and the silent device benchmark. These hosted Linux machines do not measure phone or tablet hardware.`,
    '## Startup',
    'Times are in seconds. The app ran on a single core. First sound and cold first sound come from the app row. CPU time and longest slice come from one call to benchmarkDevice.',
    table(
      [
        'Architecture',
        'CPU',
        'Cores',
        'Runtime',
        'Run',
        'First sound',
        'Cold first sound',
        'CPU time',
        'Longest slice',
      ],
      data.map((row) => row.startup)
    ),
    '## Real-time factor',
    `The phrase was “${text}” with seed 1. Each value is the fastest render time divided by audio duration. Values below 1 are faster than playback. JS and Rust use one thread. The 3D tiers also report multithreaded Rust.`,
    table(
      [
        'Tier',
        ...data.flatMap(({ arch }) =>
          ['JS', 'Rust', 'Rust MT'].map((engine) => `${arch} ${engine}`)
        ),
      ],
      AUDIO_TIERS.map(({ name }, i) => [
        name,
        ...data.flatMap(({ tiers }) => tiers[i]),
      ])
    ),
    '## Reproduce',
    'Download the artifacts from the linked runs and pass the two directories containing performance-tiers.json, app-evaluation.json and device-benchmark.json to `node experiments/issue-83-speed-report.mjs x64 arm64`.',
  ].join('\n\n');
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  console.log(speedReport(process.argv.slice(2).map(readRun)));
}
