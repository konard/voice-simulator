import {
  analyzeFrames,
  buildCodebook,
  invertArticulation,
  articulationPlan,
  renderPlan,
  synthesize,
  presetHeadConfig,
  melCepstralDistortion,
} from '../src/index.js';
import {
  applyRenderEnvelope,
  renderEnvelope,
} from '../src/recognition/render-envelope.js';
import { LANDMARK_SENTENCES } from '../scripts/landmark-material.mjs';
const head = presetHeadConfig('male');
const codebook = buildCodebook(head, { size: 512 });
for (const rate of [16000, 8000]) {
  const opts = {
    head,
    sampleRate: rate,
    solver: 'waveguide',
    engine: 'js',
    seed: 1,
  };
  const { samples } = synthesize(LANDMARK_SENTENCES[0][1], opts);
  const f = analyzeFrames(samples, rate);
  const tr = invertArticulation(f, { voice: head, codebook });
  const audio = renderPlan(
    { ...articulationPlan(tr), envelope: undefined },
    opts
  );
  const env = renderEnvelope(f);
  for (let i = 0; i < 4; i++) {
    console.log(rate, i, melCepstralDistortion(samples, audio, rate));
    applyRenderEnvelope(audio, rate, env);
  }
}
