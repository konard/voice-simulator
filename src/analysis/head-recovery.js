/** Local, opt-in simulator settings in a private RIFF chunk. Unlicense. */
import { readTag, writeTag, quantize } from '../audio/pcm.js';
import {
  HEAD_PARAMETERS,
  normalizeHeadConfig,
  presetHeadConfig,
  randomHeadConfig,
} from '../head-config.js';
import { synthesize } from '../synthesize.js';
import { presetScorer } from './preset-comparison.js';
import { fitVoice } from './voice-fit.js';

const TAG = 'vsHd';
const MAX_BYTES = 32768;

// Adler-32 over both the recording and settings. This catches accidental
// edits (including stale settings after trimming), and is not authentication.
function checksum(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return b * 65536 + a;
}

function checkedHead(head) {
  if (
    !head ||
    Object.keys(head).length !== HEAD_PARAMETERS.length ||
    !HEAD_PARAMETERS.every(
      ({ key, min, max }) =>
        Object.hasOwn(head, key) &&
        Number.isFinite(head[key]) &&
        head[key] >= min &&
        head[key] <= max
    )
  ) {
    throw new Error('Invalid WAV head parameters');
  }
  return normalizeHeadConfig(head);
}

function readPayload(view, bytes, body, end) {
  const length = end - body;
  if (
    body + length + (length % 2) !== bytes.length ||
    length < 5 ||
    length > MAX_BYTES ||
    view.getUint32(end - 4, true) !== checksum(bytes.subarray(0, end - 4))
  ) {
    throw new Error('Invalid WAV head chunk or modified recording');
  }
  const payload = JSON.parse(
    new globalThis.TextDecoder('utf-8', { fatal: true }).decode(
      bytes.subarray(body, end - 4)
    )
  );
  if (payload.version !== 1) {
    throw new Error('Unsupported WAV head version');
  }
  return checkedHead(payload.head);
}

/** Read settings from a complete simulator WAV. Return null if absent. */
export function readWavHead(bytes) {
  if (
    bytes.length < 12 ||
    readTag(bytes, 0) !== 'RIFF' ||
    readTag(bytes, 8) !== 'WAVE'
  ) {
    throw new Error('Expected RIFF WAVE');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let format = false;
  let data = false;
  let head = null;
  while (offset < bytes.length) {
    const tag = readTag(bytes, offset);
    const length = view.getUint32(offset + 4, true);
    const body = offset + 8;
    const end = body + length;
    offset = end + (length % 2);
    if (offset > bytes.length) {
      throw new Error('Truncated WAV chunk');
    }
    if (tag === 'fmt ') {
      format = length >= 16;
    } else if (tag === 'data') {
      data = format && length > 0;
    } else if (tag === TAG) {
      head = readPayload(view, bytes, body, end);
    }
  }
  const declared = view.getUint32(4, true) + 8;
  // encodeWav excludes the trailing pad byte of odd-sized PCM from RIFF size.
  if (
    !data ||
    (declared !== bytes.length &&
      !(head === null && declared % 2 && declared + 1 === bytes.length))
  ) {
    throw new Error('Invalid WAV structure');
  }
  return head;
}

/** Store only the normalized simulator parameters. Never store a transcript,
 * speaker name, file path, or unknown properties from the input object. */
export function embedWavHead(bytes, head) {
  if (readWavHead(bytes)) {
    throw new Error('WAV already contains head settings');
  }
  const payload = new globalThis.TextEncoder().encode(
    JSON.stringify({
      version: 1,
      head: normalizeHeadConfig(head),
    })
  );
  const size = payload.length + 4;
  const output = new Uint8Array(bytes.length + 8 + size + (size % 2));
  output.set(bytes);
  const view = new DataView(output.buffer);
  view.setUint32(4, output.length - 8, true);
  writeTag(output, bytes.length, TAG);
  view.setUint32(bytes.length + 4, size, true);
  output.set(payload, bytes.length + 8);
  const end = bytes.length + 8 + payload.length;
  view.setUint32(end, checksum(output.subarray(0, end)), true);
  return output;
}

const BANK = [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
];

// Compare independent phrases in order and stop at the first difference.
// Never accept a matching prefix, a missing tail or an all-silent render.
function matchesPcm(samples, sampleRate, transcript, synthesis, convert) {
  const phrases = Array.isArray(transcript) ? transcript : [transcript];
  let offset = 0;
  let audible = false;
  for (const phrase of phrases) {
    const rendered = synthesize(phrase, synthesis);
    if (
      rendered.sampleRate !== sampleRate ||
      offset + rendered.samples.length > samples.length
    ) {
      return false;
    }
    for (const value of rendered.samples) {
      const sample = samples[offset++];
      const measured = convert(sample);
      if (!Number.isFinite(sample) || convert(value) !== measured) {
        return false;
      }
      audible ||= measured !== 0;
    }
  }
  return audible && offset === samples.length;
}

function candidateHead(preset, seed) {
  return seed === undefined
    ? presetHeadConfig(preset)
    : randomHeadConfig(seed, { preset });
}

// Select an entire known simulator head only on explicit request. Without
// words this is always an estimate, even if exactly one candidate is left.
function closestTemplate(samples, sampleRate, options, candidates) {
  const score = presetScorer(samples, sampleRate, options.synthesis?.physics);
  let lowest = Infinity;
  let best = null;
  for (const preset of candidates) {
    const head = candidateHead(preset, options.headSeed);
    const cost = score(head);
    if (cost < lowest) {
      lowest = cost;
      best = { method: 'template', head, preset };
    }
  }
  if (!best) {
    throw new Error('No voiced preset candidates');
  }
  return best;
}

function sampleConverter(precision = 'pcm16') {
  if (precision === 'float32') {
    return Math.fround;
  }
  if (precision !== 'pcm16' && precision !== 'pcm24') {
    throw new RangeError('waveformPrecision must be pcm16, pcm24 or float32');
  }
  const bits = precision === 'pcm24' ? 24 : 16;
  return (sample) => quantize(sample, bits);
}

// A finite hypothesis test for synthetic speech. Require agreement at every
// sample at the selected PCM precision, including timing. Comparing PCM24
// at 16 bits would round the recording twice but the candidate only once.
function waveformMatch(samples, sampleRate, options, candidates) {
  const convert = sampleConverter(options.waveformPrecision);
  for (const preset of candidates) {
    const head = candidateHead(preset, options.headSeed);
    if (
      matchesPcm(
        samples,
        sampleRate,
        options.transcript,
        {
          ...options.synthesis,
          head,
        },
        convert
      )
    ) {
      return { method: 'waveform', head, preset };
    }
  }
  return null;
}

/**
 * Infer a plausible simulator head from decoded speech. No container access.
 * For unmatched speech use pitch and tract length to choose a size prior,
 * leaving observed controls alone. Keep track of every assumed parameter.
 */
export function estimateHead(samples, sampleRate, options = {}) {
  const candidates = options.presets ?? BANK;
  if (!candidates.length) {
    throw new RangeError('Choose at least one head preset');
  }
  if (options.transcript) {
    const match = waveformMatch(samples, sampleRate, options, candidates);
    if (match) {
      return match;
    }
  } else if (options.presetOnly) {
    return closestTemplate(samples, sampleRate, options, candidates);
  }
  const fit = fitVoice(samples, sampleRate, { refine: false, maxDuration: 10 });
  let best = null;
  for (const preset of candidates) {
    for (let step = 0; step <= 10; step++) {
      const prior = presetHeadConfig(preset, step / 10);
      // Same scales as nearestPreset: 3 semitones and one centimetre.
      const cost =
        (4 * Math.log2(fit.head.pitch / prior.pitch)) ** 2 +
        (fit.head.vocalTractLength - prior.vocalTractLength) ** 2;
      if (!best || cost < best.cost) {
        best = { preset, prior, cost };
      }
    }
  }
  const head = { ...fit.head };
  const assumed = [];
  for (const { key, group } of HEAD_PARAMETERS) {
    if (fit.parameters[key].source === 'default') {
      assumed.push(key);
      if (group === 'anatomy') {
        head[key] = best.prior[key];
      }
    }
  }
  return { method: 'estimate', head, preset: best.preset, assumed };
}
