/** Attribution and coverage checks for the architecture comparison. Unlicense. */
import { expect, it } from 'test-anywhere';
import { speedReport } from '../experiments/issue-83-speed-report.mjs';
import { AUDIO_TIERS } from '../src/perf/lod.js';

function run(arch, runner) {
  const shared = { commit: '3'.repeat(40), runner };
  const cpu = `${arch} test CPU`;
  return {
    performance: {
      ...shared,
      machine: { cpu, arch, cores: 4, runtime: 'node' },
      text: 'Test phrase.',
      rows: AUDIO_TIERS.flatMap(({ name: tier, solver, sampleRate }) => {
        const engines = ['js', 'rust'];
        if (solver === 'fdtd3d') {
          engines.push('rust-mt');
        }
        return engines.map((engine) => ({
          task: 'synthesis',
          tier,
          solver,
          sampleRate,
          engine,
          rtf: 0.5,
        }));
      }),
    },
    app: {
      ...shared,
      cpu,
      pinned: true,
      runs: {
        app: { js: { metrics: { firstSound: 0.2, coldFirstSound: 1 } } },
      },
    },
    device: { ...shared, cpu, cpuSeconds: 0.3, longestSlice: 0.14 },
  };
}

it('compares every tier on two architectures', () => {
  const x64 = run('x64', '100-1');
  const arm = run('arm64', '200-2');
  const report = speedReport([x64, arm]);
  expect(report.includes('arm64 Rust MT')).toBe(true);
  expect(report.match(/0\.50000/gu).length).toBe(48);
  expect(report.includes('/actions/runs/200')).toBe(true);
  expect(() => speedReport([x64, x64])).toThrow();
  arm.performance.rows.pop();
  expect(() => speedReport([x64, arm])).toThrow();
});

it('rejects mixed jobs, commits, processors and missing timings', () => {
  for (const change of [
    { runner: '201-1' },
    { commit: '4'.repeat(40) },
    { cpu: 'different' },
    { longestSlice: null },
  ]) {
    const arm = run('arm64', '200-1');
    Object.assign(arm.device, change);
    expect(() => speedReport([run('x64', '100-1'), arm])).toThrow();
  }
});
