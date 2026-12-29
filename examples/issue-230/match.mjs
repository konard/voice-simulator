// Refine an aligned simulation offline. Use only with permission to copy
// the reference. The gain trajectories can carry intelligible speech.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../../src/audio/wav.js';
import { refine } from './refine.mjs';
const [recording, draft, destination, rounds = '16'] = process.argv.slice(2);
if (!destination) {
  throw new Error('Expected reference.wav simulation.wav result.wav [rounds]');
}
const input = decodeWav(readFileSync(recording));
const original = decodeWav(readFileSync(draft));
for (const { pass, audio } of refine(input, original, Number(rounds))) {
  if (pass === Number(rounds)) {
    writeFileSync(destination, encodeWav(audio.samples, audio.sampleRate));
  }
}
