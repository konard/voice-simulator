/** Compare the effect of imposing whisper spans on periodic speech. Unlicense. */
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
const options = { tier: 'medium', seed: 1, engine };
const settings = scoreRenderSettings(options, { engine });
for (const id of process.argv.slice(2)) {
  const item = loadGolden().find((x) => x.id === id);
  const { samples, sampleRate } = item;
  const duration = samples.length / sampleRate;
  const { score, recognition: r } = copyRecording(samples, sampleRate, options);
  const pitch = pitchTrack(samples, sampleRate);
  console.log(
    id,
    r.ipa,
    r.modes.map(({ notation, phonation, start, end }) => [
      notation,
      phonation,
      start,
      end,
    ])
  );
  for (const [label, modes] of [
    ['all', r.modes],
    ['no-whisper', r.modes.filter((m) => !m.phonation?.whisper)],
    ['none', []],
  ]) {
    const plan = warpPlan(
      planRecording(r.ipa, r.languages[0]?.language, score.voice, modes),
      r.segments,
      { duration }
    );
    const gain = applyPitch(plan, samples, sampleRate, modes, true);
    const active = plan.channels.voicing.reduce(
      (n, v) => n + Number(v > 0.05),
      0
    );
    matchLoudness(plan, samples, sampleRate, 1, settings);
    const output = renderScore(
      {
        ...toScore(plan, { ...r, modes }, score.voice),
        voicing: gain,
        planDuration: plan.duration,
        duration,
      },
      options
    );
    const { mcd, lsd, f0 } = compareRecordings(item, output);
    const predicted = pitchTrack(output.samples, output.sampleRate);
    console.log(
      id,
      label,
      active,
      plan.frameCount,
      gain?.values.filter((v) => v > 0.5).length,
      'missed',
      pitch.filter((p, i) => p && !predicted[i]).length,
      'mcd lsd cents vde',
      ...[mcd, lsd, f0.rmseCents, f0.vde].map((v) => v?.toFixed(3))
    );
  }
}
