/** Inspect the direction of isolated breath envelopes and pitch. Unlicense. */
import { synthesize, presetHeadConfig, recognizeModes } from '../src/index.js';
import { analyzeFrames } from '../src/recognition/frontend.js';
import { trackPitchFrames } from '../src/recognition/pitch.js';
import { quantile } from '../src/recognition/mode-features.js';
import { trackFormants } from '../src/recognition/formants.js';
for (const tier of ['minimal', 'telephone']) {
  for (const preset of ['male', 'female', 'child']) {
    for (const name of [
      'inhale',
      'exhale',
      'sigh',
      'filler',
      'um',
      'throat',
      'cough',
      'click',
      'laugh',
    ]) {
      const { samples, sampleRate } = synthesize(`⸨${name}⸩`, {
        tier,
        ipa: true,
        head: presetHeadConfig(preset),
        engine: 'js',
        seed: 1,
      });
      const frames = analyzeFrames(samples, sampleRate, { hop: 0.01 });
      const pitch = trackPitchFrames(frames, { minF0: 35 });
      const heard = recognizeModes(samples, sampleRate, {
        words: [],
      }).modes.map((m) => m.sound);
      const formants = trackFormants(frames, { pitch });
      const peak = quantile(frames.energy.slice(0, frames.count), 0.95);
      const active = Array.from({ length: frames.count }, (_, i) => i).filter(
        (i) => frames.energy[i] > peak - 15
      );
      const median = (cb) => Math.round(quantile(active.map(cb)));
      const parts = [
        Math.round(peak),
        active.length,
        active.at(-1) - active[0] + 1,
        median((i) => formants.frequency[4 * i]),
        median((i) => formants.frequency[4 * i + 1]),
        +(
          active.filter((i) => pitch.strength[i] >= 0.9 && pitch.f0[i] > 0)
            .length / active.length
        ).toFixed(2),
        median((i) => pitch.strength[i] * 100),
        ...active
          .filter((t, i) => i && t - active[i - 1] > 1)
          .map((t) => 'gap' + t),
      ];
      if (['filler', 'um', 'throat'].includes(name)) {
        const edges = [active.slice(3, 14), active.slice(-14, -3)];
        for (const band of edges) {
          parts.push(
            Math.round(quantile(band.map((i) => formants.frequency[4 * i]))),
            Math.round(quantile(band.map((i) => frames.energy[i])))
          );
        }
        parts.push(
          Math.round(
            quantile(
              active.slice(15, 25).map((i) => frames.energy[i]),
              0.1
            )
          )
        );
      }
      console.log(tier, preset, name, heard[0] ?? '-', parts.join(' '));
    }
  }
}
