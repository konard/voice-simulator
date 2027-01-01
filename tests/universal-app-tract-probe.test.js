import { describe, it, expect } from 'test-anywhere';
import {
  estimateFlow,
  lfGeometry,
  playbackShape,
  playbackNose,
  voxelPath,
  ringCentre,
  sectionAt,
} from '../examples/universal-app/src/viewer/tract-probe.js';
import { DEFAULT_HEAD } from '../src/head-config.js';
import { AUDIO_TIERS } from '../src/perf/lod.js';
import { VoiceRenderer } from '../src/acoustics/voice.js';
import { planUtterance } from '../src/articulation/plan.js';
import { tractShape } from '../src/articulation/tract-shape.js';
import { VOWEL_CORRECTIONS_3D } from '../src/articulation/vowel-calibration.js';
import { VOWEL_LENGTH_SCALE_3D } from '../src/articulation/vowel-space.js';
import { arcPoint, tractCenterline } from '../src/geometry/centerline.js';
import { tubeMesh, tractAxes } from '../src/geometry/mesh.js';

describe('live tract probe', () => {
  it('follows the waveguide at each control resolution and the 3D vowel table', () => {
    const plan = planUtterance('ˈima');
    for (const tier of AUDIO_TIERS.filter(
      (entry) => entry.solver === 'waveguide'
    )) {
      const renderer = new VoiceRenderer(plan, { ...tier, startTime: 0.05 });
      renderer.render(new Float32Array(1));
      const shape = playbackShape(renderer.state, plan.head, tier);
      expect([...shape.areas]).toEqual([...renderer.shape.areas]);
      expect(shape.teeth.gap).toBe(renderer.shape.teeth.gap);
      expect(shape.velumArea).toBe(renderer.shape.velumArea);
    }
    const state = { height: 0.9, backness: 0.15, rounding: 0.1 };
    const shape = playbackShape(state, plan.head, { solver: 'fdtd3d' });
    const reference = tractShape(state, plan.head, {
      vowelCorrections: VOWEL_CORRECTIONS_3D,
    });
    expect([...shape.areas]).toEqual([...reference.areas]);
    expect(shape.length).toBe(reference.length);
    expect([...shape.areas]).not.toEqual([
      ...tractShape(state, plan.head).areas,
    ]);
  });

  it('keeps the airway bend on the voxel grid and moves only the source plane', () => {
    const { layout } = tractCenterline(DEFAULT_HEAD);
    for (const tier of AUDIO_TIERS.filter(
      (entry) => entry.solver === 'fdtd3d'
    )) {
      const { dx } = tier;
      const shape = playbackShape({}, DEFAULT_HEAD, tier);
      const place = (steps, previous) =>
        voxelPath(
          DEFAULT_HEAD,
          {
            ...shape,
            length: (layout.length - steps * dx) * VOWEL_LENGTH_SCALE_3D,
          },
          tier,
          previous
        );
      const path = place(1.2);
      expect(path.length).toBe(layout.length - dx);
      const i = 17;
      const point = arcPoint(
        dx + ((i + 0.5) * path.length) / path.count,
        layout
      ).point;
      expect([...path.points.slice(3 * i, 3 * i + 3)]).toEqual(point);
      expect(place(0.45, 1).rise).toBe(1);
      expect(place(0.3, 1).rise).toBe(0);
      expect(place(-0.8).length).toBe(layout.length + dx);
      expect(Math.abs(place(30).rise * dx)).toBeLessThanOrEqual(
        layout.length / 4
      );
    }
  });

  it('matches the actual nasal tube and moving port at every waveguide tier', () => {
    const plan = planUtterance('ˈima');
    for (const tier of AUDIO_TIERS.filter(
      (entry) => entry.solver === 'waveguide'
    )) {
      const renderer = new VoiceRenderer(plan, { ...tier });
      const shape = playbackShape({}, plan.head, tier);
      for (const area of [0, 1.1]) {
        renderer.solver.setShape(shape.areas, area, shape.velumIndex);
        const nose = playbackNose(plan.head, tier, area);
        const reference = renderer.solver.noseAreas;
        expect(nose.areas.length).toBe(reference.length);
        expect(
          nose.areas.every((x, i) => Math.abs(x - reference[i]) < 1e-12)
        ).toBe(true);
      }
    }
    const voxel = { solver: 'fdtd3d' };
    expect(playbackNose(plan.head, voxel, 0).areas[0]).toBe(
      playbackNose(plan.head, voxel, 1).areas[0]
    );
  });

  it('measures section centres at both endpoints and follows displaced lumen rings', () => {
    const shape = playbackShape({ height: 1 }, DEFAULT_HEAD, { sections: 12 });
    expect(sectionAt(shape, 0)).toEqual({
      index: 0,
      area: shape.areas[0],
      distance: shape.length / 24,
    });
    expect(sectionAt(shape, 1).index).toBe(11);
    const path = tractCenterline(DEFAULT_HEAD, {
      sections: 12,
      length: shape.length,
    });
    const axes = tractAxes(DEFAULT_HEAD, tractShape({}, DEFAULT_HEAD).areas);
    const mesh = tubeMesh(path, shape.areas, { axes, lod: 0 });
    const { index, area } = sectionAt(shape, 0.5);
    const centre = ringCentre(mesh, index);
    const offset = Math.hypot(
      ...centre.map((v, i) => v - path.points[3 * index + i])
    );
    const shift = axes(area, index / 11)[2];
    expect(Math.abs(shift)).toBeGreaterThan(0.001);
    expect(Math.abs(offset - Math.abs(shift))).toBeLessThan(1e-6);
  });

  it('reduces whisper airflow at a fricative without modifying the frame', () => {
    const state = { whisper: 1, voicing: 1, aspiration: 0, lungPressure: 800 };
    const shape = playbackShape(state, DEFAULT_HEAD);
    const glottis = { ...shape.glottis };
    const fricative = { ...shape, frication: { ...shape.frication, gain: 1 } };
    expect(lfGeometry(fricative, DEFAULT_HEAD).mean).toBeLessThan(
      lfGeometry(shape, DEFAULT_HEAD).mean
    );
    expect(estimateFlow(fricative, state, DEFAULT_HEAD).flow).toBeLessThan(
      estimateFlow(shape, state, DEFAULT_HEAD).flow
    );
    expect(shape.glottis).toEqual(glottis);
  });

  it('conserves estimated flow through the nasal junction and stops without drive', () => {
    const state = { voicing: 1, velum: 0, lungPressure: 800 };
    const closed = playbackShape(state, DEFAULT_HEAD);
    const air = estimateFlow(closed, state, DEFAULT_HEAD);
    expect(air.nasal).toBe(0);
    expect(air.oral).toBeGreaterThan(0);
    const open = playbackShape({ ...state, velum: 1 }, DEFAULT_HEAD);
    const split = estimateFlow(open, state, DEFAULT_HEAD);
    expect(split.nasal).toBeGreaterThan(0);
    expect(Math.abs(split.flow - split.oral - split.nasal)).toBeLessThan(1e-9);
    expect(estimateFlow(open, { lungPressure: 0 }, DEFAULT_HEAD).flow).toBe(0);
  });
});
