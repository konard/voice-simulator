// Fit a stationary set of band gains per IPA base. All simulations are
// 16 kHz. Clip frame errors before averaging and shrink sparse groups
// toward an unchanged response with four zero-gain observations.
import { resample } from '../src/audio/resample.js';
import { mfcc, METRIC_DEFAULTS } from '../src/metrics/spectrum.js';
import { dtw } from '../src/metrics/dtw.js';
import { lookup, energy } from '../examples/issue-230/response.mjs';
const centres = [
  0, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6500, 8000,
];
export function calibrate(pairs) {
  const groups = new Map();
  const targets = {};
  for (const { audio, reference } of pairs) {
    const key = lookup(audio);
    const target = resample(reference.samples, reference.sampleRate, 16000);
    const a = energy(audio.samples, centres);
    const b = energy(target, centres);
    const { path } = dtw(mfcc(audio.samples, 16000), mfcc(target, 16000));
    for (const [i, j] of path) {
      const phone = key(i * METRIC_DEFAULTS.hop + METRIC_DEFAULTS.window / 2);
      if (!phone) {
        continue;
      }
      if (!groups.has(phone)) {
        groups.set(phone, []);
        targets[phone] = centres.map(() => 0);
      }
      for (let k = 0; k < centres.length; k++) {
        targets[phone][k] += b[j][k];
      }
      groups.get(phone).push(a[i].map((v, k) => b[j][k] - v));
    }
  }
  for (const [phone, values] of groups) {
    targets[phone] = targets[phone].map((sum) =>
      Math.round(sum / values.length)
    );
  }
  const table = Object.fromEntries(
    [...groups].map(([phone, values]) => [
      phone,
      centres.map((_, k) =>
        Math.round(
          values.reduce(
            (sum, v) => sum + Math.min(18, Math.max(-18, v[k])),
            0
          ) /
            (4 + values.length)
        )
      ),
    ])
  );
  return { centres, table, targets };
}
