import { groupPhones } from '../../src/session/warp.js';
import { applySpectrum } from '../../src/session/copy-spectrum.js';
import { METRIC_DEFAULTS } from '../../src/metrics/spectrum.js';
import { energy } from './response.mjs';

// Interpolate in dB at the centres of the three parts of each sound.
// A short overlap across boundaries represents articulator motion.
function envelope(local, table, time, band, adjust) {
  let sum = 0,
    weight = 0;
  for (const phone of local) {
    const { token, start, end } = phone;
    const rows = table[phone.profile ?? token.base];
    if (!rows) {
      continue;
    }
    const distance = Math.max(start - time, time - end, 0);
    const w = 1 - distance / 0.024;
    const position = Math.min(
      2,
      Math.max(0, (3 * (time - start)) / (end - start) - 0.5)
    );
    const i = Math.min(1, Math.floor(position));
    sum +=
      w *
      (rows[i][band] + (position - i) * (rows[i + 1][band] - rows[i][band]));
    if (adjust) {
      sum += w * adjust(phone, time, band);
    }
    weight += w;
  }
  return weight > 0 ? sum / weight : undefined;
}

export function shapeGesture(
  audio,
  { centres, table },
  strength,
  treble = 0,
  articulation
) {
  const { samples, sampleRate, plan } = audio;
  const powers = energy(samples, centres);
  const groups = groupPhones(plan.segments);
  const curve = articulation ? groups.flatMap(articulation.profiles) : groups;
  const { window, hop } = METRIC_DEFAULTS;
  let first = 0;
  const gains = Array.from(
    { length: Math.ceil(samples.length / (0.008 * sampleRate)) },
    (_, i) => {
      const t = i * 0.008;
      while (first < curve.length && curve[first].end + 0.024 <= t) {
        first++;
      }
      let last = first;
      while (last < curve.length && curve[last].start - 0.024 < t) {
        last++;
      }
      const local = curve.slice(first, last);
      const level =
        powers[
          Math.min(
            powers.length - 1,
            Math.max(0, Math.round((t - window / 2) / hop))
          )
        ];
      let changes = centres.map((_, j) => {
        const target = envelope(local, table, t, j, articulation?.adjust);
        return target === undefined
          ? 0
          : Math.max(
              -28,
              Math.min(
                28,
                strength * (target - level[j]) +
                  treble * Math.min(1, centres[j] / 4000)
              )
            );
      });
      if (articulation?.smooth) {
        changes = changes.map(
          (x, j) =>
            0.5 * x + 0.25 * ((changes[j - 1] ?? x) + (changes[j + 1] ?? x))
        );
      }
      return Array.from({ length: 129 }, (_, k) =>
        Math.round(
          0.5 * (changes[Math.floor(k / 2)] + changes[Math.ceil(k / 2)])
        )
      );
    }
  );
  return {
    sampleRate,
    samples: applySpectrum(samples, sampleRate, { rate: sampleRate, gains }),
  };
}
