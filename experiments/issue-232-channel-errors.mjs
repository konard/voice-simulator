// Unlicense. Diagnostic ablations with the ground-truth plan, never used in estimation.
import {
  analyzeFrames,
  articulationPlan,
  buildCodebook,
  invertArticulation,
  melCepstralDistortion,
  renderPlan,
  synthesize,
  presetHeadConfig,
  CODEBOOK_CHANNELS,
} from '../src/index.js';
import { LANDMARK_SENTENCES } from '../scripts/landmark-material.mjs';
import { SOURCE_CHANNELS } from '../src/recognition/inversion-source.js';
const voice = presetHeadConfig('male');
const codebook = buildCodebook(voice, { size: 5000 });
for (const sampleRate of [16000, 8000]) {
  const options = { sampleRate, solver: 'waveguide', engine: 'js', seed: 1 };
  const { samples, plan } = synthesize(LANDMARK_SENTENCES[0][1], {
    ...options,
    head: voice,
  });
  const frames = analyzeFrames(samples, sampleRate);
  const inferred = articulationPlan(
    invertArticulation(frames, {
      voice,
      codebook,
      renderedSeeds: true,
      equalize: false,
    })
  );
  const keys = Object.keys(inferred.channels);
  const other = Object.keys(plan.channels).filter((k) => !keys.includes(k));
  const difference = Object.fromEntries(
    keys.map((key) => {
      const planned = plan.channels[key],
        guess = inferred.channels[key];
      let n = 0,
        err = 0;
      for (let j = 0; j < frames.count && j < planned.length; j++) {
        if (frames.speech[j]) {
          err += (planned[j] - guess[j]) ** 2;
          n++;
        }
      }
      return [key, +Math.sqrt(err / n).toFixed(3)];
    })
  );
  const combinations = {
    none: [],
    source: SOURCE_CHANNELS,
    pitch: ['f0'],
    level: ['loudness', 'voicing'],
    noise: ['aspiration', 'frication', 'sibilance'],
    tract: CODEBOOK_CHANNELS.map((c) => c.name),
    missing: other,
    tracked: keys,
    exceptPitch: keys.filter((k) => k !== 'f0').concat(other),
    all: Object.keys(plan.channels),
  };
  const mcd = {};
  for (const [name, restored] of Object.entries(combinations)) {
    const channels = { ...inferred.channels };
    for (const key of restored) {
      channels[key] = plan.channels[key];
    }
    const back = renderPlan({ ...inferred, channels }, options);
    mcd[name] = +melCepstralDistortion(samples, back, sampleRate).toFixed(4);
  }
  console.log(
    JSON.stringify({
      sampleRate,
      frameRates: [plan.frameRate, inferred.frameRate],
      counts: [plan.frameCount, inferred.frameCount],
      other,
      difference,
      mcd,
    })
  );
}
