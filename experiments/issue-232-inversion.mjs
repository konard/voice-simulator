/** Small paired observation check on a recording, without any speaker fit. Unlicense. */
import {
  DEFAULT_HEAD,
  analyzeFrames,
  articulationPlan,
  buildCodebook,
  invertArticulation,
  melCepstralDistortion,
  renderPlan,
  trackFormants,
  trackPitch,
} from '../src/index.js';
import { loadGolden } from '../tests/helpers/golden.js';

const [{ id, samples, sampleRate }] = loadGolden({ limit: 1 });
const frames = analyzeFrames(samples, sampleRate);
const options = {
  codebook: buildCodebook(DEFAULT_HEAD, { size: 5000 }),
  pitch: trackPitch(frames),
};
options.formants = trackFormants(frames, {
  pitch: options.pitch,
  vocalTractLength: DEFAULT_HEAD.vocalTractLength,
});
console.log(id, sampleRate, options.codebook.stats.rows);
for (const renderedSeeds of [false, true, true]) {
  const started = globalThis.performance.now();
  const track = invertArticulation(frames, { ...options, renderedSeeds });
  const inversionMs = globalThis.performance.now() - started;
  const rendered = renderPlan(articulationPlan(track), {
    sampleRate,
    solver: 'waveguide',
    engine: 'js',
    seed: 1,
  });
  console.log({
    renderedSeeds,
    inversionMs,
    mcd: melCepstralDistortion(samples, rendered, sampleRate),
  });
}
