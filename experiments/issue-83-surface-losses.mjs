/** Run with node experiments/issue-83-surface-losses.mjs. */
import { rms } from '../src/acoustics/analysis.js';
import { VoiceRenderer } from '../src/acoustics/voice.js';
import { buildVoxelModel } from '../src/acoustics/voxel-model.js';
import { planUtterance } from '../src/articulation/plan.js';
import { DEFAULT_HEAD, getHeadParameter } from '../src/head-config.js';

const dx = 1;
const model = buildVoxelModel(DEFAULT_HEAD, { dx });
const plan = planUtterance('ˈa');
const sampleRate = 16000;

function render(solver, head) {
  const voice = new VoiceRenderer(plan, {
    head,
    solver,
    sampleRate,
    model,
    dx,
    seed: 1,
  });
  const samples = new Float32Array(900);
  voice.render(samples);
  return samples;
}

console.log('First 900 samples of [ˈa], 16 kHz, seed 1, JS, 1 cm FDTD cells');
console.log(
  'Solver,parameter,min RMS,default RMS,max RMS,RMS(min-max)/RMS(default)'
);
for (const solver of ['fdtd3d', 'fdtd2d', 'waveguide']) {
  const base = rms(render(solver, {}));
  for (const key of [
    'surfaceMoisture',
    'tongueLoss',
    'palateLoss',
    'toothLoss',
    'lipLoss',
  ]) {
    const { min, max } = getHeadParameter(key);
    const low = render(solver, { [key]: min });
    const high = render(solver, { [key]: max });
    const change = rms(low.map((x, i) => x - high[i])) / base;
    console.log(
      [
        solver,
        key,
        ...[rms(low), base, rms(high), change].map((x) => x.toFixed(8)),
      ].join(',')
    );
  }
}
