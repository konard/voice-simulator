import { describe, expect, it } from 'test-anywhere';
import { measureClapOffsets } from '../examples/universal-app/src/engine/calibration-offsets.js';

const sampleRate = 16000;

function clap(frame, gain = 1) {
  const samples = new Float32Array(sampleRate);
  samples.set(
    [0.4, -0.7, 0.2, -0.3, -0.1, 0.5, 0.3].map((x) => x * gain),
    frame
  );
  return samples;
}

function capture(...channels) {
  const files = channels.map((samples, i) => ({
    filename: `mic-${i}.wav`,
    pcm: () => samples,
  }));
  const tracks = files.map(({ filename }) => ({ filename, gaps: [] }));
  return { files, metadata: { sampleRate, devices: [{ tracks }] } };
}

describe('common clap arrival times', () => {
  it('preserves the recording and measures sign across gain and polarity changes', () => {
    const original = clap(3000);
    const before = original.slice();
    const take = capture(original, clap(3200, -0.2), clap(2950, 0.5));
    const { reference, channels } = measureClapOffsets(take);
    expect(reference).toBe('mic-0.wav');
    expect(channels[1].delayFrames).toBe(200);
    expect(channels[1].delayMs).toBe(12.5);
    expect(channels[2].delayFrames).toBe(-50);
    expect(original.every((x, i) => x === before[i])).toBe(true);
    expect(take.metadata.devices[0].tracks[0]).toEqual({
      filename: reference,
      gaps: [],
    });
  });

  it('does not assign a numerical offset to missing, faint or repeated signals', () => {
    const twice = clap(3000);
    twice.set(twice.slice(3000, 3010), 6000);
    const { reference, channels } = measureClapOffsets(
      capture(new Float32Array(), clap(3000, 0.0001), twice)
    );
    expect(reference).toBe(null);
    expect(channels.map((c) => c.reason)).toEqual([
      'missing',
      'weak',
      'ambiguous',
    ]);
    expect(channels.some((c) => 'delayFrames' in c)).toBe(false);
  });

  it('skips an interrupted reference and rejects distant or unrelated transients', () => {
    const different = new Float32Array(sampleRate);
    for (let i = 0; i < 64; i++) {
      different[3000 + i] = ((i % 2 ? 1 : -1) * (64 - i)) / 64;
    }
    const take = capture(clap(3000), clap(3500), clap(9000), different);
    take.metadata.devices[0].tracks[0].gaps.push([2950, 3000]);
    const { reference, channels } = measureClapOffsets(take);
    expect(reference).toBe('mic-1.wav');
    expect(channels.map((c) => c.reason)).toEqual([
      'gap',
      'reference',
      'out-of-range',
      'mismatch',
    ]);
  });
});
