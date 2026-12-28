/** Small signal and geometry checks for issue 83. No playback or files. */
import { describe, it, expect } from 'test-anywhere';
import { rms } from '../src/acoustics/analysis.js';
import { Fdtd3d } from '../src/acoustics/fdtd3d.js';
import { sectionLosses } from '../src/acoustics/surface-loss.js';
import { tubeTransfer } from '../src/acoustics/transfer.js';
import { VoiceRenderer } from '../src/acoustics/voice.js';
import {
  buildVoxelModel,
  CELL_TRACT,
  voxelLosses,
} from '../src/acoustics/voxel-model.js';
import { planUtterance } from '../src/articulation/plan.js';
import { DEFAULT_HEAD, getHeadParameter } from '../src/head-config.js';
import {
  FramePlanner,
  RustVoiceRenderer,
} from '../src/engine/rust-renderer.js';
import { loadRustEngine, noRust } from './helpers/rust-engine.js';
import { itUnless } from './helpers/skip.js';
import { maxError } from './helpers/engine-features.js';

const model = buildVoxelModel(DEFAULT_HEAD, { dx: 1 });
const plan = planUtterance('ˈa');
const solvers = ['waveguide', 'fdtd2d', 'fdtd3d'];
const keys = [
  'surfaceMoisture',
  'tongueLoss',
  'palateLoss',
  'toothLoss',
  'lipLoss',
];

function settings(solver, head, teeth) {
  return { head, solver, teeth, model, sampleRate: 16000, dx: 1, seed: 1 };
}

function render(solver, head, teeth = true) {
  const renderer = new VoiceRenderer(plan, settings(solver, head, teeth));
  const samples = new Float32Array(900);
  expect(renderer.render(samples)).toBe(samples.length);
  return samples;
}

describe('oral boundary losses', () => {
  it('uses the original coefficients at neutral settings', () => {
    expect(sectionLosses(DEFAULT_HEAD, 44)).toBe(null);
    expect(voxelLosses(model)).toBe(null);
    for (const solver of solvers) {
      expect(maxError(render(solver, {}), render(solver, DEFAULT_HEAD))).toBe(
        0
      );
    }
  });
  it('preserves the length of sub-grid dental rows on the reduced solvers', () => {
    for (const count of [5, 21, 44]) {
      const profile = sectionLosses({ toothLoss: 2 }, count);
      const depth =
        (profile.reduce((sum, factor) => sum + factor - 1, 0) *
          DEFAULT_HEAD.vocalTractLength) /
        count;
      expect(Math.abs(depth - DEFAULT_HEAD.incisorThickness)).toBeLessThan(
        1e-12
      );
    }
  });
  it('limits moisture to the mouth and follows the moving walls', () => {
    const solver = new Fdtd3d({ model, head: { surfaceMoisture: 1 } });
    const areas = new Float64Array(44).fill(6);
    solver.setShape(areas, 0, 10, { gap: 1 });
    const open = solver.surfaceContact.slice();
    expect(open.some((v) => v > 1)).toBe(true);
    expect(open.some((v, i) => solver.surfaceLoss[i] - v > 1e-3)).toBe(true);
    expect(
      open.every((v, i) => model.cells[i].kind === CELL_TRACT || v === 1)
    ).toBe(true);
    solver.setShape(areas.fill(0.1, 26, 30), 0, 10, { gap: 0.1 });
    expect(
      open.some((v, i) => Math.abs(v - solver.surfaceContact[i]) > 1e-3)
    ).toBe(true);
    expect(solver.damping.every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it('queues the changing surface damping for WebGPU', () => {
    // The host packs the real coefficients before the first GPU submission.
    const device = {
      limits: {
        maxComputeInvocationsPerWorkgroup: 64,
        maxComputeWorkgroupSizeX: 64,
      },
      createBuffer: () => ({}),
      createComputePipeline: () => ({}),
      createShaderModule: () => ({}),
    };
    const solver = new Fdtd3d({ model, head: { surfaceMoisture: 1 }, device });
    const reference = new Fdtd3d({ model, head: { surfaceMoisture: 1 } });
    const neutral = new Fdtd3d({ model });
    const { gpu } = solver;
    for (const area of [6, 0.2]) {
      const areas = new Float64Array(44).fill(6).fill(area, 26, 30);
      for (const target of [solver, reference, neutral]) {
        target.setShape(areas, 0, 10, { gap: 1 });
      }
      solver.queueStep(1, 30, 0);
      const start = gpu.segments.at(-1)[2] + gpu.trackedLinks.length;
      const damping = gpu.data.f32.subarray(
        start,
        start + gpu.trackedLinks.length
      );
      expect(
        damping.every(
          (v, i) => v === Math.fround(reference.damping[gpu.trackedLinks[i]])
        )
      ).toBe(true);
      expect(
        damping.some(
          (v, i) => v !== Math.fround(neutral.damping[gpu.trackedLinks[i]])
        )
      ).toBe(true);
    }
    expect(gpu.segments.length).toBe(2);
  });
  it('damps the independent frequency-domain tract model too', () => {
    const areas = new Float64Array(44).fill(3);
    const transfer = (m) =>
      tubeTransfer(areas, 16.5, 500, { head: { surfaceMoisture: m } });
    expect(transfer(1)).toBeLessThan(transfer(0));
  });
  it('resolves the two vertical surfaces separately on the 3D grid', () => {
    const tongue = render('fdtd3d', { tongueLoss: 2 });
    const palate = render('fdtd3d', { palateLoss: 2 });
    expect(maxError(tongue, palate)).toBeGreaterThan(1e-4);
  });
  for (const solver of solvers) {
    it(`${solver} packs a profile only for edited surfaces`, () => {
      const base = new FramePlanner(plan, settings(solver, {}, true));
      const edited = new FramePlanner(
        plan,
        settings(solver, { lipLoss: 2 }, true)
      );
      if (solver === 'waveguide') {
        expect(edited.config.length - base.config.length).toBe(base.sections);
        return;
      }
      const count =
        solver === 'fdtd2d'
          ? new Float64Array(base.model.buffer, base.model.byteOffset, 5)[2]
          : model.cells.length;
      expect(edited.model.length - base.model.length).toBe(8 * count);
    });
    it(`${solver} applies each material and skips absent teeth`, () => {
      const base = rms(render(solver, {}));
      expect(base).toBeGreaterThan(0.001);
      for (const key of keys) {
        const { min, max } = getHeadParameter(key);
        const low = render(solver, { [key]: min });
        const high = render(solver, { [key]: max });
        expect(rms(low)).toBeGreaterThan(base);
        expect(rms(high)).toBeLessThan(base);
        expect(rms(high)).toBeGreaterThan(base / 2);
        expect(maxError(low, high)).toBeGreaterThan(1e-6);
      }
      expect(
        maxError(
          render(solver, {}, false),
          render(solver, { toothLoss: 0 }, false)
        )
      ).toBe(0);
    });
    itUnless(noRust)(
      `${solver} uses the same surface profile in Rust`,
      async () => {
        const head = {
          surfaceMoisture: 0.9,
          tongueLoss: 1.5,
          palateLoss: 0.4,
          toothLoss: 0.1,
          lipLoss: 2,
        };
        const js = render(solver, head);
        const rust = new RustVoiceRenderer(
          await loadRustEngine(),
          plan,
          settings(solver, head, true)
        );
        try {
          const samples = new Float32Array(js.length);
          expect(rust.render(samples)).toBe(samples.length);
          expect(maxError(samples, js)).toBeLessThan(1e-6);
        } finally {
          rust.free();
        }
      }
    );
  }
});
