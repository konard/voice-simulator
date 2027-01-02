/** Small paired observation check on a recording, without any speaker fit. Unlicense. */
import {
  DEFAULT_HEAD,
  analyzeFrames,
  articulationPlan,
  buildCodebook,
  invertArticulation,
  melCepstralDistortion,
  renderPlan,
  synthesize,
  presetHeadConfig,
  trackFormants,
  trackPitch,
} from '../src/index.js';
import { sampleState } from '../src/articulation/tract-shape.js';
import { LANDMARK_SENTENCES } from '../scripts/landmark-material.mjs';
import { loadGolden } from '../tests/helpers/golden.js';

// Only the final evaluation sees the generating plan.
function rms(frames, track, plan) {
  const sum = { height: 0, backness: 0 };
  let n = 0;
  for (let t = 0; t < frames.count; t++) {
    if (!frames.speech[t] || frames.periodicity[t] < 0.45) {
      continue;
    }
    const truth = sampleState(plan, frames.startTime + t * frames.hop);
    for (const key of Object.keys(sum)) {
      sum[key] += (track.channels[key][t] - truth[key]) ** 2;
    }
    n++;
  }
  return {
    height: Math.sqrt(sum.height / n),
    backness: Math.sqrt(sum.backness / n),
  };
}

function compare({ id, samples, sampleRate, plan }, voice, codebook) {
  const frames = analyzeFrames(samples, sampleRate);
  const options = {
    voice,
    codebook,
    pitch: trackPitch(frames),
  };
  options.formants = trackFormants(frames, {
    pitch: options.pitch,
    vocalTractLength: voice.vocalTractLength,
  });
  console.log(id, sampleRate, options.codebook.stats.rows);
  for (const renderedSeeds of [false, true, true, undefined]) {
    const started = globalThis.performance.now();
    const track = invertArticulation(frames, { ...options, renderedSeeds });
    const inversionMs = globalThis.performance.now() - started;
    const render = (equalize) =>
      renderPlan(articulationPlan(track, { equalize }), {
        sampleRate,
        solver: 'waveguide',
        engine: 'js',
        seed: 1,
      });
    console.log({
      model:
        renderedSeeds === undefined
          ? 'calibrated'
          : renderedSeeds
            ? 'rendered'
            : 'lpc',
      inversionMs,
      ...(plan && rms(frames, track, plan)),
      mcd: melCepstralDistortion(samples, render(false), sampleRate),
      equalized: melCepstralDistortion(samples, render(true), sampleRate),
    });
  }
}

if (process.argv.includes('--sentence')) {
  const voice = presetHeadConfig('male');
  const book = buildCodebook(voice, { size: 5000 });
  for (const sampleRate of [16000, 8000]) {
    const audio = synthesize(LANDMARK_SENTENCES[0][1], {
      head: voice,
      sampleRate,
      solver: 'waveguide',
      engine: 'js',
      seed: 1,
    });
    compare({ id: 'synthetic', ...audio }, voice, book);
  }
} else {
  const [recording] = loadGolden({ limit: 1 });
  compare(recording, DEFAULT_HEAD, buildCodebook(DEFAULT_HEAD, { size: 5000 }));
}
