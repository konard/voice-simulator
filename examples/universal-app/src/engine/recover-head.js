import {
  estimateHead,
  readWavHead,
} from '../../../../src/analysis/head-recovery.js';
import { decodeWav } from '../../../../src/audio/wav.js';
import { textToIpa } from '../../../../src/g2p/index.js';

// Mirror the app's one-sentence worker request. The seed is a string, even
// when it consists only of digits. Resetting a preset clears that string.
function renderRecipe({ transcript, seed, ipa, tier }) {
  if (!transcript.trim()) {
    return {};
  }
  return {
    transcript: ipa
      ? transcript
      : textToIpa(transcript, { lang: 'en', accent: 'en-US', markup: false })
          .ipa,
    headSeed: seed || undefined,
    synthesis: {
      physics: 'continuous',
      ipa: true,
      lang: 'en',
      seed,
      tier,
      engine: 'js',
    },
  };
}

export function recoverHead(bytes, { ignoreSettings, recipe }) {
  const saved = ignoreSettings ? null : readWavHead(bytes);
  if (saved) {
    return { method: 'settings', head: saved };
  }
  const { samples, sampleRate } = decodeWav(bytes);
  return estimateHead(samples, sampleRate, renderRecipe(recipe));
}
