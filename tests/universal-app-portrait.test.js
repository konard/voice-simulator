import { describe, it, expect } from 'test-anywhere';
import { DEFAULT_HEAD, synthesize } from '../src/index.js';
import {
  detectPortrait,
  fitPortrait,
  projection,
} from '../examples/universal-app/src/viewer/portrait.js';

function fixture(light) {
  const width = 180;
  const height = 210;
  const data = new Uint8ClampedArray(width * height * 4).fill(light);
  const mark = (cx, cy, w, h) => {
    for (let y = cy - h; y <= cy + h; y++) {
      for (let x = cx - w; x <= cx + w; x++) {
        const i = 4 * (y * width + x);
        data.fill(light / 4, i, i + 3);
      }
    }
  };
  mark(60, 84, 7, 3);
  mark(120, 84, 7, 3);
  mark(90, 124, 9, 2);
  mark(90, 147, 26, 4);
  return { width, height, data };
}

describe('frontal portrait registration', () => {
  it('finds paired eyes, nose base and lip corners under different exposure', () => {
    for (const light of [75, 215]) {
      const { points: p, weak } = detectPortrait(fixture(light));
      expect(weak).toBe(false);
      for (const [key, x, y] of [
        ['leftEye', 60, 84],
        ['rightEye', 120, 84],
        ['nose', 90, 124],
        ['leftLip', 64, 147],
        ['rightLip', 116, 147],
      ]) {
        expect(Math.abs(p[key][0] - x)).toBeLessThan(4);
        expect(Math.abs(p[key][1] - y)).toBeLessThan(4);
      }
    }
  });
  it('flags blank images and rejects crossed landmarks', () => {
    const image = fixture(120);
    image.data.fill(128);
    const { points, weak } = detectPortrait(image);
    expect(weak).toBe(true);
    expect(fitPortrait({ ...points, rightLip: points.leftLip })).toBe(null);
  });
  it('anchors the projected texture and transfers corrected mouth width to synthesis', () => {
    const { points } = detectPortrait(fixture(130));
    const corrected = { ...points, leftLip: [60, 146], rightLip: [120, 148] };
    const project = projection(corrected);
    expect(project(-2.5, -4.6)).toEqual(corrected.leftLip);
    expect(project(2.5, -4.6)).toEqual(corrected.rightLip);
    expect(project(0, -2)).toEqual(corrected.nose);
    const fit = fitPortrait(corrected);
    expect(fit.mouthWidth).toBeGreaterThan(1.15);
    const render = (mouthWidth) =>
      synthesize('a', {
        ipa: true,
        tier: 'medium',
        seed: 1,
        head: { ...DEFAULT_HEAD, ...fit, mouthWidth },
      }).samples;
    const reference = render(1);
    expect(
      render(fit.mouthWidth).some((v, i) => Math.abs(v - reference[i]) > 1e-5)
    ).toBe(true);
  });
});
