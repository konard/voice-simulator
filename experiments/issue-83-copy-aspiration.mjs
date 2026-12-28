/** Check aspiration fits in a saved telephone score. Unlicense. */
import { readFileSync } from 'node:fs';
import { loadGolden } from '../tests/helpers/golden.js';
import { resample } from '../src/audio/resample.js';
import {
  renderDraft,
  applyPitch,
  matchLoudness,
} from '../src/session/copy-prosody.js';
import { planRecording, scoreRenderSettings } from '../src/session/score.js';
import { warpPlan } from '../src/session/warp.js';
import { renderPlan } from '../src/acoustics/voice.js';
import { logSpectralDistance } from '../src/metrics/distortion.js';
import { pitchTrack, f0Errors } from '../src/metrics/pitch.js';
import { analyzePitchFrames } from '../src/recognition/frontend.js';
import { trackPitchFrames } from '../src/recognition/pitch.js';
const [name, file] = process.argv.slice(2);
const score = JSON.parse(readFileSync(file, 'utf8'));
const item = loadGolden().find((x) => x.id === name);
const rate = 8000;
const samples = resample(item.samples, item.sampleRate, rate);
const x = samples.slice(0, rate * 5);
const modes = score.modes.filter((m) => m.phonation?.whisper === 0.5);
const settings = scoreRenderSettings(score.render, {});
for (const aspirationLevel of [1, 0.5, 0.25, 0.125]) {
  const voice = {
    ...score.voice,
    breathing: { ...score.voice.breathing, aspirationLevel },
  };
  for (const phase of ['raw', 'voiced', 'matched']) {
    const plan = warpPlan(
      planRecording(score.ipa, score.language, voice, score.modes),
      score.segments,
      { duration: score.duration }
    );
    plan.duration = Math.min(plan.duration, x.length / rate);
    plan.frameCount = Math.min(
      plan.frameCount,
      Math.ceil(plan.duration * plan.frameRate) + 1
    );
    applyPitch(plan, x, rate, score.modes, phase !== 'raw');
    if (phase === 'matched') {
      matchLoudness(plan, x, rate, 1);
    }
    const draft = renderDraft(plan, 1);
    const actual = renderPlan(plan, settings);
    for (const [target, output, r] of [
      [resample(x, rate, 16000), draft, 16000],
      [x, resample(draft, 16000, 8000), 8000],
      [x, actual, 8000],
    ]) {
      const f0 = f0Errors(pitchTrack(target, r), pitchTrack(output, r));
      const track = (z) => trackPitchFrames(analyzePitchFrames(z, r));
      const a = track(target),
        b = track(output);
      const errors = [];
      for (let i = 0; i < a.strength.length; i++) {
        const t = i * a.hop + a.startTime;
        if (
          modes.some((m) => t >= m.start && t < m.end) &&
          a.f0[i] &&
          b.f0[i]
        ) {
          errors.push(Math.abs(a.strength[i] - b.strength[i]));
        }
      }
      const lsd = (u, v) => logSpectralDistance(u, v, r).toFixed(3);
      console.log(
        aspirationLevel,
        phase,
        output === actual ? 'tel' : r,
        lsd(target, output),
        Math.round(f0.rmseCents),
        f0.vde.toFixed(3),
        errors.length,
        errors.length
          ? (errors.reduce((v, z) => v + z, 0) / errors.length).toFixed(3)
          : null,
        modes.map((m) =>
          lsd(
            ...[target, output].map((z) =>
              z.slice(Math.round(m.start * r), Math.round(m.end * r))
            )
          )
        )
      );
    }
  }
}
