/** Controlled simulator round trip. No stored head settings or external data. */
import {
  decodeWav,
  encodeWav,
  headModelObj,
  presetHeadConfig,
  synthesize,
} from '../src/index.js';
import { estimateHead } from '../src/analysis/head-recovery.js';

const transcript = 'Hello there.';
const synthesis = { physics: 'continuous', tier: 'wideband', seed: 1 };
for (const preset of [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
]) {
  const head = presetHeadConfig(preset);
  const { samples, sampleRate } = synthesize(transcript, {
    ...synthesis,
    head,
  });
  const pcm = decodeWav(encodeWav(samples, sampleRate)).samples;
  const estimate = estimateHead(pcm, sampleRate);
  const candidate = estimateHead(pcm, sampleRate, { transcript, synthesis });
  console.log(
    JSON.stringify({
      preset,
      nearest: estimate.preset,
      pitchHz: [head.pitch, estimate.head.pitch],
      lengthCm: [head.vocalTractLength, estimate.head.vocalTractLength],
      methodWithRecipe: candidate.method,
      sameObj: headModelObj(head) === headModelObj(candidate.head),
    })
  );
}
