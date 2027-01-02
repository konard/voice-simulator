/** How far is speech from the simulator's phone centroids? Unlicense. */
import { analyzeFrames } from '../src/index.js';
import {
  createObserver,
  tractModel,
} from '../src/recognition/tract-observations.js';
import { TUNING } from '../scripts/decoder-tuning-material.mjs';
import {
  DECODER_VOICES,
  renderDecoderText,
} from '../tests/helpers/decoder-material.js';
import { loadGolden } from '../tests/helpers/golden.js';

function distance(frames, voice) {
  const observe = createObserver(frames, tractModel(frames, voice));
  let count = 0;
  let sum = 0;
  for (let t = 0; t < frames.count; t++) {
    if (frames.speech[t]) {
      sum += observe(t).best;
      count++;
    }
  }
  return sum / count;
}

for (const rate of [16000, 8000]) {
  for (const [lang, sentences] of Object.entries(TUNING)) {
    for (const [index, text] of sentences.entries()) {
      const voice = index % 2 ? DECODER_VOICES.female : DECODER_VOICES.male;
      const { samples } = renderDecoderText(text, voice, rate, lang);
      const frames = analyzeFrames(samples, rate);
      console.log(
        JSON.stringify({
          rate,
          id: `${lang}-${index}`,
          simulator: distance(frames, voice),
        })
      );
    }
  }
  for (const { samples, sampleRate, id } of loadGolden()) {
    const frames = analyzeFrames(samples, sampleRate, { rate });
    const [low, high] = Object.values(DECODER_VOICES).map((voice) =>
      distance(frames, voice)
    );
    console.log(JSON.stringify({ rate, id, low, high }));
  }
}
