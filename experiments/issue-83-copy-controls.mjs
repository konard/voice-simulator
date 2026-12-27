/** Diagnose the source of copy errors with a fixed transcription. Unlicense. */
import { modalSource } from '../src/session/copy-source.js';
import { createEngine } from '../src/engine/index.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { copyVoice } from '../src/session/voice-session.js';
import { planRecording, renderScore, toScore } from '../src/session/score.js';
import { logSpectralDistance } from '../src/metrics/distortion.js';
import { resample } from '../src/audio/resample.js';
import {
  applyPitch,
  renderDraft,
  matchLoudness,
} from '../src/session/copy-prosody.js';
import { warpPlan } from '../src/session/warp.js';
import { loadGolden } from '../tests/helpers/golden.js';
const engine = await createEngine({ engine: 'rust', threads: 1 });
console.log(
  'Source, draft LSD (pitch, +voicing, +gain), medium MCD, LSD, F0 RMSE cents, correlation, VDE'
);
for (const lang of process.argv.length > 2
  ? process.argv.slice(2)
  : ['en', 'ru']) {
  const [item] = loadGolden({ lang, limit: 1 });
  const { id, samples, sampleRate } = item;
  const duration = samples.length / sampleRate;
  const { recognition: r, voice } = copyVoice(samples, sampleRate, { engine });
  console.log(id);
  for (const [name, v] of Object.entries({
    fit: voice,
    modal: modalSource(voice),
  })) {
    const plan = warpPlan(
      planRecording(r.ipa, r.languages[0]?.language, v, r.modes),
      r.segments,
      { duration }
    );
    applyPitch(plan, samples, sampleRate, r.modes, false);
    const compareDraft = () =>
      logSpectralDistance(
        resample(samples, sampleRate, 16000),
        renderDraft(plan, 1),
        16000
      );
    const before = compareDraft();
    const voicing = applyPitch(plan, samples, sampleRate, r.modes, true);
    const mask = compareDraft();
    matchLoudness(plan, samples, sampleRate, 1);
    const score = {
      ...toScore(plan, r, v),
      voicing,
      planDuration: plan.duration,
      duration,
    };
    const output = renderScore(score, { tier: 'medium', engine, seed: 1 });
    const { mcd, lsd, f0 } = compareRecordings(item, output);
    console.log(
      name,
      [
        before,
        mask,
        compareDraft(),
        mcd,
        lsd,
        f0.rmseCents,
        f0.correlation,
        f0.vde,
      ]
        .map((x) => x?.toFixed(3))
        .join(' ')
    );
  }
}
