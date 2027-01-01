// Unlicense. Compare blind choices on simulator speech without WAV settings.
import {
  decodeWav,
  encodeWav,
  presetHeadConfig,
  randomHeadConfig,
  synthesize,
} from '../src/index.js';
import { estimateHead } from '../src/analysis/head-recovery.js';
const bank = [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
];
const development = [
  'Hello there.',
  'The north wind and the sun.',
  'Birds sing.',
  'Did you hear that?',
  'I like blue skies.',
  'Five red apples.',
];
const heldOut = [
  'The boat came home.',
  'Where is my cap?',
  'Janet took a taxi.',
  'Please pass the salt.',
  'Clouds move quickly.',
  'One, two.',
];
const evaluate = process.argv.includes('--held-out');
for (const tier of ['wideband', 'telephone']) {
  for (const physics of ['continuous', 'classic']) {
    for (const [n, text] of (evaluate ? heldOut : development).entries()) {
      const headSeed = evaluate && n % 2 ? String(170 + n) : undefined;
      const heads = bank.map((preset) =>
        headSeed
          ? randomHeadConfig(headSeed, { preset })
          : presetHeadConfig(preset)
      );
      for (const [i, preset] of bank.entries()) {
        const { samples, sampleRate } = synthesize(text, {
          head: heads[i],
          tier,
          seed: n + (evaluate ? 37 : 7),
          physics,
          lang: 'en',
        });
        const pcm = decodeWav(encodeWav(samples, sampleRate)).samples;
        const baseline = estimateHead(pcm, sampleRate).preset;
        const match = estimateHead(pcm, sampleRate, {
          presetOnly: true,
          headSeed,
          synthesis: { physics },
        });
        const sameHead = Object.keys(heads[i]).every(
          (key) => heads[i][key] === match.head[key]
        );
        console.log(
          JSON.stringify({
            tier,
            physics,
            text,
            headSeed,
            preset,
            baseline,
            selected: match.preset,
            sameHead,
          })
        );
      }
    }
  }
}
