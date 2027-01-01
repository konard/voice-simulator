import { Buffer } from 'node:buffer';
import { readSample } from '../../../src/audio/pcm.js';
import { encodeWav } from '../../../src/audio/wav.js';

const MAX_PACKETS = 8192;
const MAX_SAMPLES = 3_000_000;

function within(n, min, max) {
  return Number.isInteger(n) && n >= min && n <= max;
}

// Core Audio linear PCM flags. Non-mixable and mono planar buffers have
// the same byte layout as their mixable and interleaved counterparts.
function pcmFormat({ flags, bits, channels, bytesPerFrame }) {
  const planar = Boolean(flags & 32);
  if (!within(flags, 0, 127) || flags & 16 || (channels > 1 && planar)) {
    throw new Error('Unsupported PCM flags or planar channel layout');
  }
  const type = flags & 5;
  const integer = type === 4 && [8, 16, 24, 32].includes(bits);
  const floating = type === 1 && [32, 64].includes(bits);
  if ((!integer && !floating) || bytesPerFrame !== (bits / 8) * channels) {
    throw new Error('Unsupported PCM type or frame padding');
  }
  return {
    bitDepth: bits,
    little: !(flags & 2),
    kind: floating ? 'float' : 'int',
  };
}

function packetView(packet, index) {
  const { frames, bytesPerFrame, pcm } = packet;
  const size = frames * bytesPerFrame;
  if (typeof pcm !== 'string' || pcm.length !== 4 * Math.ceil(size / 3)) {
    throw new Error(`Incorrect PCM length in packet ${index}`);
  }
  const data = Buffer.from(pcm, 'base64');
  if (data.length !== size || data.toString('base64') !== pcm) {
    throw new Error(`Invalid base64 PCM in packet ${index}`);
  }
  return new DataView(data.buffer, data.byteOffset, size);
}

function timeline(audio, first) {
  const { sampleRate, channels } = first;
  const fields = ['sampleRate', 'channels', 'flags', 'bits', 'bytesPerFrame'];
  const gaps = [];
  let frames = 0;
  const starts = [];
  for (const [index, packet] of audio.entries()) {
    if (fields.some((field) => packet?.[field] !== first[field])) {
      throw new Error(`Missing packet or format change at packet ${index}`);
    }
    const { seconds, frames: count } = packet;
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      !within(count, 1, sampleRate)
    ) {
      throw new Error(`Invalid timestamp or length in packet ${index}`);
    }
    const start = Math.round(seconds * sampleRate);
    if (start < frames) {
      throw new Error(`Overlapping or out-of-order packet ${index}`);
    }
    if (start > frames) {
      gaps.push({ start: frames, frames: start - frames });
    }
    frames = start + count;
    if (frames > 10 * sampleRate || frames * channels > MAX_SAMPLES) {
      throw new Error(`Duration or sample limit exceeded at packet ${index}`);
    }
    starts.push(start);
  }
  return { starts, frames, gaps };
}

/** Export a fixed-format take. Frame zero is the scan origin, even if the
 * microphone started later. Reject ambiguous packets before publishing WAVs. */
export function scanAudio(scan) {
  const audio = scan?.audio;
  if (
    scan?.schema !== 'voice-simulator/head-scan/1' ||
    !Array.isArray(audio) ||
    !within(audio.length, 1, MAX_PACKETS)
  ) {
    throw new Error('Expected head scan v1 with 1–8192 audio packets');
  }
  const first = audio[0];
  if (
    !within(first?.sampleRate, 8000, 192000) ||
    !within(first?.channels, 1, 8)
  ) {
    throw new Error('Unsupported sample rate or channel count');
  }
  const { sampleRate, channels, bits } = first;
  const format = pcmFormat(first);
  const { starts, frames, gaps } = timeline(audio, first);
  const tracks = Array.from(
    { length: channels },
    () => new Float64Array(frames)
  );
  for (const [index, packet] of audio.entries()) {
    const view = packetView(packet, index);
    let offset = 0;
    for (let frame = 0; frame < packet.frames; frame++) {
      for (const track of tracks) {
        const sample = readSample(view, offset, format);
        if (!Number.isFinite(sample)) {
          throw new Error(`Non-finite PCM in packet ${index}`);
        }
        track[starts[index] + frame] = sample;
        offset += bits / 8;
      }
    }
  }
  const options = { bitDepth: bits, float: format.kind === 'float' };
  return {
    timing: { sampleRate, channels, frames, gaps, packets: audio.length },
    wavs: tracks.map((track) => encodeWav(track, sampleRate, options)),
  };
}
