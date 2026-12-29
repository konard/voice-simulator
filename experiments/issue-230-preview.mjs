// Make mono listening copies at 16 kHz from the decoded clips.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
const out = 'experiments/out/230';
for (const id of process.argv.slice(2)) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${out}/${id}.wav`));
  const preview = resample(
    samples.subarray(0, sampleRate * 12),
    sampleRate,
    16000
  );
  writeFileSync(`${out}/${id}-preview.wav`, encodeWav(preview, 16000));
  let peak = 0,
    power = 0,
    clips = 0;
  for (const value of samples) {
    peak = Math.max(peak, Math.abs(value));
    power += value * value;
    if (Math.abs(value) >= 32767 / 32768) {
      clips++;
    }
  }
  console.log(
    JSON.stringify({
      id,
      sampleRate,
      seconds: samples.length / sampleRate,
      peak,
      clips,
      rmsDbfs: 10 * Math.log10(power / samples.length),
    })
  );
}
