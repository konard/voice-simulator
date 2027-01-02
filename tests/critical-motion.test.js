import { describe, expect, it } from 'test-anywhere';
import { approachTargets } from '../src/articulation/dynamics.js';
import { planUtterance } from '../src/articulation/plan.js';
import { sampleState } from '../src/articulation/tract-shape.js';

const response = (h) => 1 - (1 + h) * Math.exp(-h);

describe('continuous articulator motion', () => {
  it('starts from rest and follows the analytic fast closure at every frame', () => {
    const values = approachTargets(
      [
        { start: 0, end: 0.1, value: 1 },
        { start: 0.1, end: 0.2, value: 0 },
      ],
      0.006,
      200
    );
    for (let frame = 0; frame < values.length; frame++) {
      const h = Math.max(0, (frame / 200 - 0.1) / 0.006);
      expect(Math.abs(values[frame] - (1 - response(h)))).toBeLessThan(1e-7);
    }
  });

  it('preserves a pulse entirely between frame and subsample times', () => {
    const values = approachTargets(
      [
        { start: 0, end: 0.101, value: 0 },
        { start: 0.101, end: 0.1015, value: 1 },
        { start: 0.1015, end: 0.2, value: 0 },
      ],
      0.01,
      200
    );
    const expected = response(0.4) - response(0.35);
    expect(Math.abs(values[21] - expected)).toBeLessThan(1e-8);
  });

  it('integrates a free ramp and carries velocity into the hold', () => {
    const values = approachTargets(
      [
        { start: 0, end: 0.01, value: 0 },
        { start: 0.01, end: 0.03, value: -1, strength: 0 },
        { start: 0.03, end: 0.1, value: 1 },
      ],
      0.02,
      200
    );
    const ramp = (h) => h - 2 + (2 + h) * Math.exp(-h);
    expect(Math.abs(values[6] - ramp(1))).toBeLessThan(1e-7);
    expect(Math.abs(values[10] - (ramp(2) - ramp(1)))).toBeLessThan(1e-7);
  });

  it('does not inject velocity when a free ramp collapses to roundoff', () => {
    // Equivalent boundaries expressed as a duration and as summed intervals.
    const end = 0.1 + 0.2;
    for (const rate of [200, 1000]) {
      const values = approachTargets(
        [
          { start: 0, end: 0.3, value: 0 },
          { start: 0.3, end, value: 0, strength: 0 },
          { start: end, end: 0.4, value: 1 },
        ],
        0.03,
        rate
      );
      expect(Math.abs(values[0.33 * rate] - response(1))).toBeLessThan(1e-7);
    }
  });

  it('gives the same sampled gestures at shared times across control rates', () => {
    const ordinary = planUtterance('iʃaputa', {
      frameRate: 200,
      physics: 'continuous',
    });
    const fine = planUtterance('iʃaputa', {
      frameRate: 1000,
      physics: 'continuous',
    });
    let maximum = 0;
    for (let frame = 0; frame < ordinary.frameCount - 1; frame++) {
      const time = frame / ordinary.frameRate;
      const a = sampleState(ordinary, time);
      const b = sampleState(fine, time);
      for (const name of ['jaw', 'lipAmount', 'tongueLocation', 'height']) {
        maximum = Math.max(maximum, Math.abs(a[name] - b[name]));
      }
    }
    expect(maximum).toBeLessThan(1e-6);
  });
});
