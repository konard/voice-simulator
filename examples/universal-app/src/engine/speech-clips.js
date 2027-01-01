import { prepareUtterance, utteranceTimeline } from '../../../../src/index.js';

// A pause-delimited phrase is an independent render from the first play onward. Never
// splice a continuous simulation at a changed word: coarticulation looks
// ahead, and oscillator phase, noise, pressure and listener state persist.
// Split *after* transcription so decimals, abbreviations and dictionary
// changes use the same context as the complete text.
function continuous(transcription, request) {
  return (
    request.ipa ||
    request.instrument ||
    request.room ||
    request.enclosure ||
    request.microphone ||
    request.breaths ||
    request.requiresCopyConsent ||
    request.text.includes('<') ||
    transcription.modes?.length ||
    transcription.words.some((word) => word.sound)
  );
}

export function phrases(transcription, request) {
  const { ipa, words } = transcription;
  if (continuous(transcription, request)) {
    return [transcription];
  }
  const parts = ipa.split(/(?<= [.,;!?…|]) +/u);
  if (parts.length === 1) {
    return [transcription];
  }
  const clips = [];
  let next = 0;
  for (const part of parts) {
    const first = next;
    // Align with the actual G2P items, retaining absolute source offsets.
    // If a pronunciation cannot be aligned, keep one continuous utterance.
    let offset = 0;
    while (next < words.length) {
      const value = words[next].ipa;
      if (!value) {
        return [transcription];
      }
      const position = part.indexOf(value, offset);
      if (position < 0) {
        break;
      }
      if (position > 0 && part[position - 1] !== ' ') {
        return [transcription];
      }
      offset = position + value.length;
      if (offset < part.length && part[offset] !== ' ') {
        return [transcription];
      }
      next++;
    }
    if (next === first) {
      return [transcription];
    }
    clips.push({ ipa: part, words: words.slice(first, next) });
  }
  return next === words.length ? clips : [transcription];
}

function shifted(item, at) {
  return { ...item, start: at + item.start, end: at + item.end };
}

export function planSpeech(transcription, request) {
  const language = transcription.lang;
  const clips = phrases(transcription, request);
  const timeline = { duration: 0, words: [], sounds: [] };
  const segments = [];
  for (const clip of clips) {
    const { ipa, words } = clip;
    // Use the same language defaults and mode interpretation as prepareTier
    // in the worker, including any timing changes from the accent.
    const { plan } = prepareUtterance(ipa, {
      ipa: true,
      head: request.head,
      instrument: request.instrument,
      physics: request.physics,
      lang: language,
      articulationOffsets: request.articulationOffsets,
      breaths: Boolean(request.breaths),
    });
    const local = utteranceTimeline(plan, { words, ipa, language });
    if (clips.length === 1) {
      return { plan, timeline: local, clips: [{ ipa, plan, at: 0 }] };
    }
    const at = timeline.duration;
    Object.assign(clip, { plan, at });
    for (const word of local.words) {
      timeline.words.push({
        ...shifted(word, at),
        syllables: word.syllables.map((entry) => shifted(entry, at)),
      });
    }
    for (const sound of local.sounds) {
      timeline.sounds.push(shifted(sound, at));
    }
    for (const segment of plan.segments) {
      segments.push(shifted(segment, at));
    }
    timeline.duration += plan.duration;
  }
  return {
    plan: {
      physics: clips[0].plan.physics,
      head: clips[0].plan.head,
      segments,
      duration: timeline.duration,
    },
    timeline,
    clips,
  };
}

// Keep complete takes only, with shared immutable buffers and fresh playback
// cursors. Bound both typed array storage (including large 3D fields) and
// entry count. No localStorage or disk persistence.
const CACHE_BYTES = 64 * 1024 * 1024;
const CACHE_CLIPS = 128;

function bytes(message) {
  const { samples, model, field } = message;
  return [
    samples,
    model?.positions,
    model?.kinds,
    field?.pressure,
    field?.nose,
  ].reduce((total, array) => total + (array?.buffer.byteLength ?? 0), 0);
}

export class SpeechCache {
  entries = new Map();
  size = 0;

  clear() {
    this.entries.clear();
    this.size = 0;
  }

  get(key) {
    const take = this.entries.get(key);
    if (take) {
      this.entries.delete(key);
      this.entries.set(key, take);
    }
    return take;
  }

  put(key, take) {
    if (
      !key ||
      !take ||
      take.length !== take.start.totalSamples ||
      !take.length
    ) {
      return;
    }
    while (
      this.size + take.bytes > CACHE_BYTES ||
      this.entries.size >= CACHE_CLIPS
    ) {
      const oldest = this.entries.keys().next().value;
      this.size -= this.entries.get(oldest).bytes;
      this.entries.delete(oldest);
    }
    this.entries.set(key, take);
    this.size += take.bytes;
  }
}

export function capture(take, message) {
  if (message.type === 'start') {
    return { start: message, events: [], bytes: bytes(message), length: 0 };
  }
  if (!take || (message.type !== 'chunk' && message.type !== 'tier')) {
    return take;
  }
  take.bytes += bytes(message);
  if (take.bytes > CACHE_BYTES) {
    return null;
  }
  if (message.type === 'chunk') {
    if (message.start !== take.length) {
      return null;
    }
    take.length += message.samples.length;
  }
  take.events.push(message);
  return take;
}
