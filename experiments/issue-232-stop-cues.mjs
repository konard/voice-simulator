import { analyzeFrames, presetHeadConfig, synthesize } from '../src/index.js';
function inspect(voice, rate, vowel, stop, physics, seed) {
  const { samples } = synthesize(vowel + stop + vowel, {
    head: presetHeadConfig(voice),
    ipa: true,
    sampleRate: rate,
    seed,
    solver: 'waveguide',
    engine: 'js',
    physics,
  });
  const { energy, gravity, zcr, speech, count } = analyzeFrames(samples, rate);
  for (let t = 5; t < count - 4; t++) {
    if (
      !speech[t] ||
      (gravity[t] >= 70 && energy[t] > -99) ||
      gravity[t - 1] < 70 ||
      energy[t] > energy[t - 4] - 20
    ) {
      continue;
    }
    console.log(
      physics,
      seed,
      voice,
      rate,
      vowel,
      stop,
      t,
      Array.from(energy.slice(t - 4, t + 4), Math.round).join(','),
      Array.from(gravity.slice(t - 4, t + 4), Math.round).join(','),
      Array.from(zcr.slice(t - 4, t + 4), (x) => Math.round(x * rate)).join(',')
    );
  }
}
for (const voice of ['male', 'female']) {
  for (const rate of [16000, 8000]) {
    for (const vowel of ['a', 'i', 'u']) {
      for (const stop of ['p', 't', 'k']) {
        for (const physics of ['classic', 'continuous']) {
          inspect(voice, rate, vowel, stop, physics, 1);
          inspect(voice, rate, vowel, stop, physics, 8);
        }
      }
    }
  }
}
