/** A/B the voicing mask on two short public-domain recordings. Unlicense. */
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/index.js';
import { copyRecording } from '../src/session/copy.js';
import { loadGolden } from '../tests/helpers/golden.js';

const engine = await createEngine({ engine: 'rust', threads: 1 });
const options = { engine, tier: 'medium', seed: 1 };
console.log(
  'Medium tier, Rust, seed 1. First recording of each selected language.'
);
console.log(
  'ID,measuredVoicing,MCD_dB,LSD_dB,F0_RMSE_cents,VDE,F0_correlation,timing_ms'
);
for (const lang of ['en', 'ru']) {
  const [item] = loadGolden({ lang, limit: 1 });
  let first;
  for (const voicing of [false, true]) {
    const { metrics, score } = copyRecording(item.samples, item.sampleRate, {
      ...options,
      impose: { voicing },
    });
    // Each condition uses the same recognition and fit. Only the mask
    // and its effects on pitch and the subsequent level match may differ.
    const fixed = {
      ipa: score.ipa,
      segments: score.segments,
      voice: score.voice,
      modes: score.modes,
    };
    first ??= fixed;
    assert.deepEqual(fixed, first);
    assert.equal(Boolean(score.voicing), voicing);
    const { mcd, lsd, f0, timingError } = metrics;
    const row = [mcd, lsd, f0.rmseCents, f0.vde, f0.correlation, timingError];
    console.log(
      [item.id, voicing, ...row.map((v) => v?.toFixed(4) ?? 'NA')].join(',')
    );
  }
}
