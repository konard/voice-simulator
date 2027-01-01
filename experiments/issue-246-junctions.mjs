import {
  DECODE_SENTENCES,
  renderDecoderText,
  DECODER_VOICES,
} from '../tests/helpers/decoder-material.js';
import { analyzeFrames } from '../src/index.js';
for (const [lang, texts] of Object.entries(DECODE_SENTENCES)) {
  for (const text of texts) {
    const { plan, samples } = renderDecoderText(
      text,
      DECODER_VOICES.male,
      16000,
      lang
    );
    const f = analyzeFrames(samples, 16000);
    let prev;
    for (const s of plan.segments) {
      if (s.token === prev || !s.token?.phoneme) {
        continue;
      }
      const t = Math.round(s.start * 200);
      console.log(
        lang,
        prev?.word === s.token.word ? '  ' : ' *',
        prev?.symbol,
        s.token.symbol,
        t,
        Array.from(f.energy.slice(t - 4, t + 4), Math.round).join(' '),
        Array.from(f.periodicity.slice(t - 3, t + 3), (x) =>
          Math.round(x * 10)
        ).join(' ')
      );
      prev = s.token;
    }
  }
}
