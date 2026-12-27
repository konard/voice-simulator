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
import {
  applyPitch,
  matchLevels,
  matchLoudness,
  renderedRmsTrack,
  rmsTrack,
} from '../src/session/copy-prosody.js';

import { loadGolden } from '../tests/helpers/golden.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { pitchTrack } from '../src/metrics/pitch.js';
const engine = await createEngine({ engine: 'rust', threads: 1 });
const settings = scoreRenderSettings({ tier: 'medium', seed: 1 }, { engine });
const pauses = process.argv.includes('--pauses');
for (const id of process.argv.slice(2).filter((arg) => arg !== '--pauses')) {
  const item = loadGolden().find((x) => x.id === id);
  const { samples, sampleRate } = item;
  const duration = samples.length / sampleRate;
  const { score, recognition: r } = copyRecording(samples, sampleRate, {
    engine,
    tier: 'medium',
    seed: 1,
  });
  const pitch = pitchTrack(samples, sampleRate);
  for (const trial of pauses ? ['original', 'pauses'] : [0, 0.5, 1]) {
    const floor = pauses ? 0.5 : trial;
    const plan = warpPlan(
      planRecording(r.ipa, r.languages[0]?.language, score.voice, r.modes),
      r.segments,
      { duration }
    );
    const original = plan.channels.voicing.slice();
    const mask = applyPitch(plan, samples, sampleRate, r.modes, true, floor);
    let blocked = 0;
    let voiced = 0;
    let silent = 0;
    for (let i = 0; i < plan.frameCount; i++) {
      const gain = mask?.values[i] ?? 0;
      if (gain > 0.5) {
        voiced++;
        if (original[i] * gain < 0.05) {
          blocked++;
        }
        if (plan.channels.loudness[i] === 0) {
          silent++;
        }
      }
    }
    if (trial === 'original') {
      const reference = rmsTrack(
        samples,
        sampleRate,
        plan.frameCount,
        plan.frameRate
      );
      for (let pass = 0; pass < 2; pass++) {
        const draft = renderedRmsTrack(plan, {
          solver: 'waveguide',
          sections: 22,
          sampleRate: 16000,
          seed: 1,
        });
        matchLevels(plan.channels.loudness, reference, draft);
      }
    } else {
      matchLoudness(plan, samples, sampleRate, 1, settings);
    }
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
      trial,
      'planned omissions',
      blocked,
      voiced,
      'silent during voicing',
      silent,
      'missed/extra',
      missed,
      extra,
      pitch.length,
      'mcd lsd cents vde',
      ...[mcd, lsd, f0.rmseCents, f0.vde].map((v) => v?.toFixed(3))
    );
  }
}
