import {
  estimateHead,
  readWavHead,
} from '../../../../src/analysis/head-recovery.js';
import { decodeWav } from '../../../../src/audio/wav.js';
import { textToIpa } from '../../../../src/g2p/index.js';
import { HEAD_PRESET_NAMES } from '../../../../src/head-presets.js';
import { phrases } from './speech-clips.js';

// Mirror the app's independent phrase requests. The seed is a string, even
// when it consists only of digits. Resetting a preset clears that string.
function renderRecipe({
  transcript,
  seed,
  ipa,
  tier,
  lang = 'en',
  physics = 'continuous',
  allPresets,
  presetOnly,
}) {
  const candidates = {
    presets: allPresets
      ? HEAD_PRESET_NAMES.filter((name) => name !== 'any')
      : undefined,
    headSeed: seed || undefined,
  };
  if (!transcript.trim()) {
    return presetOnly
      ? { ...candidates, presetOnly, synthesis: { physics } }
      : {};
  }
  const spoken = ipa
    ? { lang, ipa: transcript, words: [] }
    : textToIpa(transcript, { lang, accent: 'en-US', markup: false });
  return {
    transcript: phrases(spoken, { text: transcript, ipa }).map(
      (clip) => clip.ipa
    ),
    ...candidates,
    synthesis: {
      physics,
      ipa: true,
      lang: spoken.lang,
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
  const { samples, sampleRate, bitDepth, float } = decodeWav(bytes);
  return estimateHead(samples, sampleRate, {
    ...renderRecipe(recipe),
    waveformPrecision: float ? 'float32' : bitDepth === 24 ? 'pcm24' : 'pcm16',
  });
}
