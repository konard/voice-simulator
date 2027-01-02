// Loaded only when the user selects the experimental English reader.
import { readArticulated } from '../../../issue-230/articulation.mjs';
import reader from '../../../issue-230/reader.json' with { type: 'json' };
import envelopes from '../../../issue-230/envelopes.json' with { type: 'json' };
import { loadVoice } from '../../../../src/voice-file.js';

globalThis.onmessage = ({ data: { text, physics } }) => {
  try {
    const audio = readArticulated(text, loadVoice(reader).head, envelopes, {
      narration: true,
      physics,
    });
    globalThis.postMessage(audio, [audio.samples.buffer]);
  } catch (error) {
    globalThis.postMessage({ error: error.message });
  }
};
