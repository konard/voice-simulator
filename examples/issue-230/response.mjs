import { powerFrames } from '../../src/metrics/spectrum.js';
// One fixed response per IPA base. No timing or recording is needed at runtime.
import { groupPhones } from '../../src/session/warp.js';
import { applySpectrum } from '../../src/session/copy-spectrum.js';

export function lookup(audio) {
  const phones = groupPhones(audio.plan.segments);
  return (time) => {
    let lo = 0,
      hi = phones.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (phones[mid].end <= time) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const phone = phones[lo];
    return phone && phone.start <= time ? phone.token.base : undefined;
  };
}
export function energy(signal, centres) {
  return powerFrames(signal, 16000).map((frame) => {
    const sums = new Float64Array(centres.length);
    for (let k = 0; k < frame.length; k++) {
      const hz = (k * 8000) / (frame.length - 1);
      const j = centres.findIndex((f) => f >= hz);
      const fraction = j
        ? (centres[j] - hz) / (centres[j] - centres[j - 1])
        : 0;
      sums[j] += frame[k] * (1 - fraction);
      if (j) {
        sums[j - 1] += frame[k] * fraction;
      }
    }
    return sums.map((v) => 10 * Math.log10(v + 1e-6));
  });
}
export function applyReaderResponse(
  audio,
  { centres, table, strength, targets, balance = 0, span = 2 }
) {
  const key = lookup(audio);
  const actual = balance ? energy(audio.samples, centres) : [];
  const gains = Array.from(
    { length: Math.ceil(audio.samples.length / (0.008 * audio.sampleRate)) },
    (_, i) => {
      const t = i * 0.008;
      const frame = Math.min(
        actual.length - 1,
        Math.max(0, Math.round((t - 0.0125) / 0.01))
      );
      const rows = (span === 1 ? [-1, 0, 1] : [-2, -1, 0, 1, 2]).map(
        (delta) => {
          const phone = key(t + delta * 0.008);
          return table[phone]?.map((db, k) => {
            if (!balance) {
              return strength * db;
            }
            const measured = actual[frame][k];
            const correction = Math.min(
              24,
              Math.max(-24, targets[phone][k] - measured)
            );
            return strength * db * (1 - balance) + correction * balance;
          });
        }
      );
      const mean = centres.map(
        (_, k) =>
          rows.reduce((sum, row) => sum + (row?.[k] ?? 0), 0) / rows.length
      );
      return Array.from({ length: 129 }, (_, k) => {
        const hz = k * 62.5;
        const j = centres.findIndex((f) => f >= hz);
        const part = j ? (centres[j] - hz) / (centres[j] - centres[j - 1]) : 0;
        return Math.round(mean[j] * (1 - part) + (mean[j - 1] ?? 0) * part);
      });
    }
  );
  return {
    sampleRate: audio.sampleRate,
    samples: applySpectrum(audio.samples, audio.sampleRate, {
      rate: 16000,
      gains,
    }),
  };
}
