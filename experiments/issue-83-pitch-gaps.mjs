/** Compare independent YIN and autocorrelation decisions on the same frame centres. Unlicense. */
import { analyzePitchFrames } from '../src/recognition/frontend.js';
import { trackPitchFrames } from '../src/recognition/pitch.js';
import { pitchTrack } from '../src/metrics/pitch.js';
import { loadGolden } from '../tests/helpers/golden.js';
const ids = process.argv.slice(2);
for (const { samples, sampleRate, id } of loadGolden()) {
  if (ids.length && !ids.includes(id)) {
    continue;
  }
  const f = analyzePitchFrames(samples, sampleRate);
  const ac = trackPitchFrames(f);
  const yin = pitchTrack(samples, sampleRate);
  const bins = new Map();
  let both = 0,
    missed = 0,
    extra = 0;
  for (const [i, rate] of yin.entries()) {
    const row = Math.round((i * 0.01 + 0.02 - ac.startTime) / ac.hop);
    if (row < 0 || row >= ac.f0.length) {
      continue;
    }
    const hz = ac.f0[row];
    if (rate && hz) {
      both++;
    }
    if (hz && !rate) {
      extra++;
    }
    if (!rate || hz) {
      continue;
    }
    missed++;
    const index = Math.floor(i / 20);
    if (!bins.has(index)) {
      bins.set(index, []);
    }
    bins.get(index).push([rate, f.energy[row], f.noise[row]]);
  }
  console.log(id, 'both/missed/extra', both, missed, extra);
  if (ids.length) {
    for (const [i, group] of bins) {
      if (group.length >= 4) {
        console.log(
          (i / 5).toFixed(1),
          group.length,
          ...[0, 1, 2].map((d) =>
            (group.reduce((s, r) => s + r[d], 0) / group.length).toFixed(1)
          )
        );
      }
    }
  }
}
