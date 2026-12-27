/** Diagnose the one-shot fit on the first two real speech fixtures. Unlicense. */
import { loadGolden } from '../tests/helpers/golden.js';
import { copyVoice, fitVoice } from '../src/index.js';
import {
  blockPitch,
  createRecordingWindow,
} from '../src/session/audio-window.js';

for (const { id, lang, samples, sampleRate } of loadGolden({
  lang: 'en',
}).slice(0, 2)) {
  const window = createRecordingWindow(samples.length);
  window.push(samples);
  let voiced = 0;
  for (let i = 0; i < samples.length; i += sampleRate / 4) {
    voiced += blockPitch(
      window,
      sampleRate,
      i,
      Math.min(samples.length, i + sampleRate / 4),
      0
    ).length;
  }
  const distances = [];
  const fit = fitVoice(samples, sampleRate, {
    language: lang,
    maxRenders: 12,
    onStep: ({ distance }) => distances.push(+distance.toFixed(4)),
  });
  console.log(
    id,
    'seconds',
    samples.length / sampleRate,
    'block voiced',
    voiced / 100,
    'fit voiced',
    fit.voicedDuration,
    'simplex',
    distances.join(',')
  );
  const result = copyVoice(samples, sampleRate, { languages: [lang] });
  console.log(
    id,
    result.converged,
    result.history.map(({ state, distance }) => [state, +distance.toFixed(4)])
  );
}
