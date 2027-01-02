import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'test-anywhere';
import { scanAudio } from '../examples/universal-app/native/scan-audio.mjs';
import { decodeWav } from '../src/audio/wav.js';

const packet = {
  sampleRate: 8000,
  channels: 2,
  seconds: 1 / 8000,
  frames: 2,
  bits: 16,
  flags: 12,
  bytesPerFrame: 4,
  pcm: Buffer.from([0, 64, 0, 128, 0, 32, 0, 192]).toString('base64'),
};

function exportTake(...audio) {
  return scanAudio({ schema: 'voice-simulator/head-scan/1', audio });
}

describe('offline scan audio export', () => {
  it('keeps the scan origin, channel order and gaps', () => {
    const { wavs, timing } = exportTake(packet, {
      ...packet,
      seconds: 5 / 8000,
    });
    expect(timing.gaps).toEqual([
      { start: 0, frames: 1 },
      { start: 3, frames: 2 },
    ]);
    const [left, right] = wavs.map((wav) => decodeWav(wav));
    expect(left.sampleRate).toBe(8000);
    expect(left.channels).toBe(1);
    expect([...left.samples]).toEqual([0, 0.5, 0.25, 0, 0, 0.5, 0.25]);
    expect([...right.samples]).toEqual([0, -1, -0.5, 0, 0, -1, -0.5]);
  });

  it('converts big-endian float PCM and rejects non-finite samples', () => {
    const bytes = Buffer.alloc(8);
    bytes.writeFloatBE(-0.25);
    const take = { ...packet, channels: 1, flags: 11, bits: 32 };
    const run = () => exportTake({ ...take, pcm: bytes.toString('base64') });
    expect([...decodeWav(run().wavs[0]).samples]).toEqual([0, -0.25, 0]);
    bytes.writeFloatBE(Infinity);
    expect(run).toThrow();
  });

  it('rejects invalid, overlapping, excessive and unsupported packets', () => {
    expect(() => exportTake()).toThrow();
    expect(() => exportTake(packet, packet)).toThrow();
    const changed = { ...packet, sampleRate: 48000 };
    expect(() => exportTake(packet, changed)).toThrow();
    for (const field of [
      { pcm: '!!!!!!!!!!!!' },
      { frames: 1 },
      { seconds: -1 },
      { seconds: 1e20 },
      { channels: 10000 },
      { flags: 44 },
      { bytesPerFrame: 8 },
    ]) {
      expect(() => exportTake({ ...packet, ...field })).toThrow();
    }
  });
});
