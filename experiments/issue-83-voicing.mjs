/** Track voicing conflicts with a fixed transcription and fixed fold settings. Unlicense. */
import { createEngine } from '../src/engine/index.js';
import { copyRecording } from '../src/session/copy.js';
import {
  planRecording,
  scoreRenderSettings,
  toScore,
  renderScore,
} from '../src/session/score.js';
import { warpPlan } from '../src/session/warp.js';
import { applyPitch, matchLoudness } from '../src/session/copy-prosody.js';

import { loadGolden } from '../tests/helpers/golden.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { pitchTrack } from '../src/metrics/pitch.js';
const engine = await createEngine({ engine: 'rust', threads: 1 });
const settings = scoreRenderSettings({ tier: 'medium', seed: 1 }, { engine });
for (const id of process.argv.slice(2)) {
  const item = loadGolden().find((x) => x.id === id);
  const { samples, sampleRate } = item;
  const duration = samples.length / sampleRate;
  const { score, recognition: r } = copyRecording(samples, sampleRate, {
    engine,
    tier: 'medium',
    seed: 1,
  });
  const pitch = pitchTrack(samples, sampleRate);
  for (const floor of [0, 0.5, 1]) {
    const plan = warpPlan(
      planRecording(r.ipa, r.languages[0]?.language, score.voice, r.modes),
      r.segments,
      { duration }
    );
    const original = plan.channels.voicing.slice();
    const mask = applyPitch(plan, samples, sampleRate, r.modes, true, floor);
    let blocked = 0;
    let voiced = 0;
    for (let i = 0; i < plan.frameCount; i++) {
      const gain = mask?.values[i] ?? 0;
      if (gain > 0.5) {
        voiced++;
        if (original[i] * gain < 0.05) {
          blocked++;
        }
      }
    }
    matchLoudness(plan, samples, sampleRate, 1, settings);
    const replay = renderScore(
      {
        ...toScore(plan, r, score.voice),
        voicing: mask,
        planDuration: plan.duration,
        duration,
      },
      { tier: 'medium', engine, seed: 1 }
    );
    const output = replay.samples;
    const { mcd, lsd, f0 } = compareRecordings(item, {
      samples: output,
      sampleRate: settings.sampleRate,
    });
    const predicted = pitchTrack(output, settings.sampleRate);
    let missed = 0,
      extra = 0;
    pitch.forEach((hz, i) => {
      if (hz > 0 && !(predicted[i] > 0)) {
        missed++;
      }
      if (!hz && predicted[i] > 0) {
        extra++;
      }
    });
    console.log(
      id,
      floor,
      'planned omissions',
      blocked,
      voiced,
      'missed/extra',
      missed,
      extra,
      pitch.length,
      'mcd lsd cents vde',
      ...[mcd, lsd, f0.rmseCents, f0.vde].map((v) => v?.toFixed(3))
    );
  }
}
