// Unlicense. Check the bias of the fixed 50 ms analysis window against voiced F0.
import { synthesize, analyzeFrames, trackPitch } from '../src/index.js';
import {
  emptyState,
  addValue,
  medianSd,
  quantile,
} from '../src/analysis/voice-fit-statistics.js';
for (const pitch of [210, 118, 160, 260]) {
  const { samples, plan } = synthesize('The north wind and the sun.', {
    head: { vocalTractLength: 14, pitch, tenseness: 0.45, speechRate: 1.15 },
    sampleRate: 16000,
    solver: 'waveguide',
    engine: 'js',
    seed: 1,
  });
  const frames = analyzeFrames(samples, 16000);
  for (const minF0 of [40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150]) {
    if (minF0 > pitch * 0.75) {
      continue;
    }
    const f = trackPitch(frames, { minF0 });
    const state = emptyState();
    let err = 0,
      n = 0,
      count = 0,
      miss = 0;
    for (let i = 0; i < f.count; i++) {
      if (f.f0[i] > 0) {
        addValue(state, 'f0', f.f0[i]);
        count++;
      }
      const voiced = plan.channels.voicing[i] > 0.5;
      if (voiced !== f.f0[i] > 0) {
        miss++;
      }
      if (voiced && f.f0[i] > 0) {
        err += Math.abs(f.f0[i] - plan.channels.f0[i]);
        n++;
      }
    }
    console.log(
      pitch,
      minF0,
      count,
      miss,
      (err / n).toFixed(2),
      quantile(state, 'f0').toFixed(2),
      medianSd(state, 'f0').toFixed(3)
    );
  }
}
