/**
 * Fit one upright, centred face. Coordinates are in image pixels, with
 * left/right as seen by the viewer. No templates learned from portraits.
 */
import { getHeadParameter } from '../../../../src/head-config.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const mean = (a, b) => (a + b) / 2;
const midpoint = ([x, y], [u, v]) => [mean(x, u), mean(y, v)];

function contrastMap({ width, height, data }) {
  // Integral image. Compare small patches against their own neighbourhood
  // so shading, exposure and skin colour don't set a global threshold.
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let line = 0;
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      line += (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
      sums[(y + 1) * stride + x + 1] = line + sums[y * stride + x + 1];
    }
  }
  function patch(x, y, w, h) {
    const l = clamp(Math.round(x - w), 0, width - 1);
    const r = clamp(Math.round(x + w), l + 1, width);
    const t = clamp(Math.round(y - h), 0, height - 1);
    const b = clamp(Math.round(y + h), t + 1, height);
    return (
      (sums[b * stride + r] -
        sums[t * stride + r] -
        sums[b * stride + l] +
        sums[t * stride + l]) /
      ((r - l) * (b - t))
    );
  }
  return (x, y, w, h) => patch(x, y, w * 2, h * 3) - patch(x, y, w, h);
}

function locateEyes(width, height, contrast) {
  let best = -Infinity;
  let eyes;
  const size = Math.min(width, height);
  // Sweep interocular distances and jointly rank paired dark regions
  // and a third horizontal feature below them (the mouth).
  for (let d = size * 0.2; d <= size * 0.52; d += Math.max(1, size / 50)) {
    const step = Math.max(1, d / 28);
    for (
      let y = height * 0.2;
      y <= height * 0.61 && y + 1.12 * d < height;
      y += step
    ) {
      for (let x = width * 0.29; x < width * 0.72; x += step) {
        const a = contrast(x - d / 2, y, d * 0.095, d * 0.054);
        const b = contrast(x + d / 2, y, d * 0.095, d * 0.054);
        const lip = Math.max(
          ...[0.89, 1, 1.1, 1.2].map((k) =>
            contrast(x, y + k * d, d * 0.25, d * 0.055)
          )
        );
        const score =
          0.6 * Math.min(a, b) +
          0.4 * mean(a, b) +
          0.55 * lip -
          20 * Math.abs(x / width - 0.5) -
          15 * Math.abs(y / height - 0.42) -
          10 * Math.abs(d / size - 0.35);
        if (score > best) {
          eyes = { x, y, d, weak: Math.min(a, b) < 6 || lip < 4 };
          best = score;
        }
      }
    }
  }
  return eyes;
}

function peak(from, to, score) {
  let max = -Infinity;
  let at = from;
  for (let i = from; i <= to; i++) {
    const value = score(i);
    if (value > max) {
      max = value;
      at = i;
    }
  }
  return at;
}

export function detectPortrait(image) {
  const { width, height } = image;
  if (
    Math.min(width, height) < 32 ||
    image.data.length !== width * height * 4
  ) {
    throw new RangeError('Portrait too small');
  }
  const contrast = contrastMap(image);
  const { x, y, d, weak } = locateEyes(width, height, contrast);
  const mouthY = peak(y + 0.83 * d, Math.min(height - 1, y + 1.26 * d), (v) =>
    contrast(x, v, d * 0.23, d * 0.05)
  );
  const noseY = peak(y + 0.4 * d, mouthY - 0.16 * d, (v) =>
    contrast(x, v, d * 0.17, d * 0.045)
  );
  const corner = (sign) => {
    const lip = (u) => contrast(u, mouthY, d * 0.04, d * 0.06);
    const offset = peak(
      0.26 * d,
      0.58 * d,
      (u) =>
        lip(x + sign * (u - 0.055 * d)) -
        lip(x + sign * (u + 0.055 * d)) -
        22 * Math.abs(u / d - 0.4)
    );
    return [x + sign * offset, mouthY];
  };
  const edge = (u, v, dx, dy) => {
    const sample = (k) => contrast(u + k * dx, v + k * dy, 0.05 * d, 0.05 * d);
    return Math.abs(sample(1) - sample(-1));
  };
  const cheekY = y + 0.31 * d;
  const cheek = (sign) => {
    const offset = peak(
      d * 0.95,
      d * 1.32,
      (u) =>
        edge(x + sign * u, cheekY, d * 0.06, 0) - 28 * Math.abs(u / d - 1.16)
    );
    return [x + sign * offset, cheekY];
  };
  const chinY = peak(
    mouthY + 0.39 * d,
    mouthY + 0.91 * d,
    (v) => edge(x, v, 0, d * 0.06) - 28 * Math.abs((v - mouthY) / d - 0.63)
  );
  const points = {
    leftEye: [x - d / 2, y],
    rightEye: [x + d / 2, y],
    nose: [x, noseY],
    leftLip: corner(-1),
    rightLip: corner(1),
    leftCheek: cheek(-1),
    rightCheek: cheek(1),
    chin: [x, chinY],
  };
  for (const p of Object.values(points)) {
    p[0] = clamp(p[0], 0, width - 1);
    p[1] = clamp(p[1], 0, height - 1);
  }
  return { points, weak };
}

export function fitPortrait(p) {
  const eyes = midpoint(p.leftEye, p.rightEye);
  const lips = midpoint(p.leftLip, p.rightLip);
  const distance = p.rightEye[0] - p.leftEye[0];
  const width = p.rightCheek[0] - p.leftCheek[0];
  const height = p.chin[1] - eyes[1];
  const mouth = p.rightLip[0] - p.leftLip[0];
  const nose = p.nose[1] - eyes[1];
  if (
    !(
      distance > 1 &&
      width > distance &&
      nose > 0 &&
      p.nose[1] < lips[1] &&
      mouth > 0 &&
      p.chin[1] > lips[1]
    )
  ) {
    return null;
  }
  // Relative proportions only. Absolute lengths, pitch and internal
  // cavities cannot be measured from a photograph without calibration.
  const estimates = {
    headWidth: width / (2.32 * distance),
    headHeight: height / (1.7 * distance),
    mouthWidth: mouth / (0.8 * distance),
    noseLength: nose / (0.65 * distance),
  };
  const result = {};
  for (const [key, value] of Object.entries(estimates)) {
    const { min, max } = getHeadParameter(key);
    result[key] = clamp(Math.round(100 * value) / 100, min, max);
  }
  return result;
}

/** Three horizontal bands register the eyes, nose, lips and jaw to the
 * moving mesh. Coordinates refer to the undeformed face, in cm. */
export function projection(p) {
  const eyes = midpoint(p.leftEye, p.rightEye);
  const lips = midpoint(p.leftLip, p.rightLip);
  const eyeScale = (p.rightEye[0] - p.leftEye[0]) / 5.8;
  const lipScale = (p.rightLip[0] - p.leftLip[0]) / 5;
  const cheekScale = (p.rightCheek[0] - p.leftCheek[0]) / 14.8;
  const bands = [
    [1.6, eyes, eyeScale, (p.rightEye[1] - p.leftEye[1]) / 5.8],
    [-2, p.nose, cheekScale, 0],
    [-4.6, lips, lipScale, (p.rightLip[1] - p.leftLip[1]) / 5],
    [-10.2, p.chin, cheekScale, 0],
  ];
  return (x, y) => {
    const i = y >= -2 ? 0 : y >= -4.6 ? 1 : 2;
    const [top, a, sa, ta] = bands[i];
    const [bottom, b, sb, tb] = bands[i + 1];
    const t = clamp((top - y) / (top - bottom), 0, 1);
    const mix = (u, v) => u + (v - u) * t;
    const scale = mix(sa, sb);
    const wide = clamp((Math.abs(x) - 3) / 4, 0, 1);
    return [
      mix(a[0], b[0]) + x * (scale + (cheekScale - scale) * wide),
      mix(a[1], b[1]) + x * mix(ta, tb) - Math.max(0, y - 1.6) * eyeScale,
    ];
  };
}
