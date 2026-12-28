// Build a word index and detailed acoustic tracks for the public recordings.
// Render from text alone. The recording supplies only the comparison signal.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { powerFrames } from '../src/metrics/spectrum.js';
import { pitchTrack } from '../src/metrics/pitch.js';
import { formantTrack } from '../src/metrics/formants.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { readArticulated } from '../examples/issue-230/articulation.mjs';
import { readInStudio } from '../examples/issue-230/resonances.mjs';
import { boundaries, transferIds } from './issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
const dir = `${out}/annotated`;
mkdirSync(dir, { recursive: true });
const read = (name) =>
  JSON.parse(readFileSync(`examples/issue-230/${name}.json`));
const { head } = loadVoice(read('reader'));
const envelopes = read('envelopes');
const rate = 16000;
const files = {
  yellow: 'common_voice_en_18399610.mp3',
  apollo: 'common_voice_en_23802082.mp3',
  librivox: 'fables_01_22_aesop_64kb.mp3',
};
const ms = (t) => Math.round(t * 1000);
const db = (p) => Math.round(10 * Math.log10(p + 1e-12) * 10) / 10;
const norm = (s) => s.toLowerCase().replace(/[.,!]/g, '');

// Keep the long chapter in separate chunks. Preserve all spoken words,
// including credits. The input has manually expanded numbers.
function speak(lines, reader = readInStudio) {
  const chunks = [];
  let group = [];
  for (const line of lines) {
    if (group.length + line.length > 30) {
      chunks.push(group);
      group = [];
    }
    group.push(...line);
  }
  chunks.push(group);
  let count = 0;
  const words = [];
  const buffers = [];
  for (const chunk of chunks) {
    const text = chunk.map((w) => w.text).join(' ');
    const audio = reader(text, head, envelopes);
    const offset = count / rate;
    assert.equal(audio.timeline.words.length, chunk.length, text);
    for (const [i, w] of audio.timeline.words.entries()) {
      assert.equal(norm(w.text), norm(chunk[i].text));
      const start = ms(offset + w.start);
      const end = ms(offset + w.end);
      words.push({
        start,
        end,
        ipa: w.ipa,
        syllables: w.syllables.map((s) => [
          s.ipa,
          ms(offset + s.start),
          ms(offset + s.end),
          s.stress,
        ]),
      });
    }
    buffers.push(audio.samples);
    count += audio.samples.length;
  }
  const samples = new Float32Array(count);
  let cursor = 0;
  for (const buffer of buffers) {
    samples.set(buffer, cursor);
    cursor += buffer.length;
  }
  return { samples, words };
}

// Measurements every 10 ms. Use a common frame start for the YIN (40 ms),
// LPC (30 ms) and power spectrum (25 ms) analyses. Report RMS in dBFS
// over the hop, and spectral centroid and resonances in Hz.
function track(samples) {
  // 10 kHz gives YIN exactly 100 samples per hop. A rounded 110-sample
  // hop at 11,025 Hz would drift by 185 ms across the fable.
  const pitch = pitchTrack(resample(samples, rate, 10000), 10000);
  const formants = formantTrack(samples, rate, { pitch });
  const spectra = powerFrames(samples, rate);
  return Array.from(pitch, (f, i) => {
    const frame = spectra[i];
    let sum = 0,
      moment = 0,
      level = 0;
    if (frame) {
      for (let k = 0; k < frame.length; k++) {
        sum += frame[k];
        moment += (frame[k] * k * 8000) / (frame.length - 1);
      }
    }
    for (let j = i * 160; j < Math.min((i + 1) * 160, samples.length); j++) {
      level += samples[j] ** 2;
    }
    const peaks = [0, 1, 2].map((k) => Math.round(formants[i]?.[k]) || null);
    return [
      db(level / 160),
      Math.round(f) || null,
      ...peaks,
      sum ? Math.round(moment / sum) : null,
    ];
  });
}
function median(x) {
  const values = x.filter((v) => v !== null).sort((a, b) => a - b);
  return values.length ? values[Math.floor(values.length / 2)] : null;
}
function cut(samples, { start, end }) {
  return { samples: samples.subarray(start * 16, end * 16), sampleRate: rate };
}
function stats(samples, frames, range) {
  const { start, end } = range;
  assert.ok(start >= 0 && start < end && end <= ms(samples.length / rate));
  const part = cut(samples, range);
  let sum = 0,
    peak = 0;
  for (const x of part.samples) {
    sum += x * x;
    peak = Math.max(peak, Math.abs(x));
  }
  const local = frames.slice(Math.ceil(start / 10), Math.ceil(end / 10));
  const [f0, f1, f2, f3, centroid] = [1, 2, 3, 4, 5].map((k) =>
    median(local.map((f) => f[k]))
  );
  return {
    start,
    end,
    rms: db(sum / part.samples.length),
    peak: db(peak * peak),
    f0,
    f1,
    f2,
    f3,
    centroid,
    voiced: Math.round((local.filter((f) => f[1]).length / local.length) * 100),
  };
}

// Narration moves breath boundaries. Store a separate playback range for
// each word and phrase without changing the two measured tracks.
function addNarration(clip, lines, id) {
  const { samples, words } = speak(lines, (text, voice, table) =>
    readArticulated(text, voice, table, { narration: true })
  );
  clip.narration = `${id}-narrated.wav`;
  writeFileSync(`${dir}/${clip.narration}`, encodeWav(samples, rate));
  let cursor = 0;
  for (const phrase of clip.phrases) {
    for (const word of phrase.words) {
      const { start, end } = words[cursor++];
      word.narrated = { start, end };
    }
    phrase.narrated = {
      start: phrase.words[0].narrated.start,
      end: phrase.words.at(-1).narrated.end,
    };
  }
}

// Supply a single recording ID to update only that entry in the bundled
// index, without resynthesising the rest of the archive.
const only = process.argv[2];
const labels = boundaries();
if (only) {
  assert.ok(Object.hasOwn(labels, only), 'Unknown recording');
}
const index = only
  ? JSON.parse(
      readFileSync(`${data}/annotations/annotations.js`, 'utf8')
        .trim()
        .slice('globalThis.voiceAnnotations = '.length, -1)
    )
  : {};
for (const [id, lines] of Object.entries(labels)) {
  if (only && id !== only) {
    continue;
  }
  const isWav = id.startsWith('LJ');
  const original = isWav ? `${id}.wav` : (files[id] ?? `freesound-${id}.mp3`);
  const ref = decodeWav(
    readFileSync(isWav ? `${data}/${original}` : `${out}/${id}.wav`)
  );
  const real = resample(ref.samples, ref.sampleRate, rate);
  const { samples, words } = speak(lines);
  const name = id === 'apollo' ? 'Apollo' : id;
  const simulation = `${name}-fitted.wav`;
  const wav = encodeWav(samples, rate);
  writeFileSync(`${dir}/${simulation}`, wav);
  // Measure the saved PCM, so a player and this table agree.
  const test = decodeWav(wav).samples;
  const measured = track(real);
  const simulated = track(test);
  const compare = (a, b) => {
    const { mcd, lsd } = compareRecordings(cut(real, a), cut(test, b), {
      formants: false,
    });
    return {
      reference: stats(real, measured, a),
      model: stats(test, simulated, b),
      mcd: +mcd.toFixed(2),
      lsd: +lsd.toFixed(2),
    };
  };
  let cursor = 0;
  const phrases = lines.map((line) => {
    const targets = line.map((w) => {
      const s = words[cursor++];
      return { text: w.text, ipa: s.ipa, ...compare(w, s) };
    });
    return {
      ...compare(
        { start: line[0].start, end: line.at(-1).end },
        { start: targets[0].model.start, end: targets.at(-1).model.end }
      ),
      words: targets,
    };
  });
  index[id] = { original, simulation, phrases };
  if (id === 'LJ001-0009' || transferIds.includes(id)) {
    addNarration(index[id], lines, id);
  }
  writeFileSync(
    `${dir}/${id}.json.gz`,
    gzipSync(
      JSON.stringify({
        hopMs: 10,
        columns: ['rmsDbfs', 'f0', 'f1', 'f2', 'f3', 'centroid'],
        measured,
        simulated,
        planned: words,
      })
    )
  );
  console.log(
    JSON.stringify({
      id,
      words: words.length,
      phrases: lines.length,
      seconds: real.length / rate,
      rendered: test.length / rate,
      frames: measured.length,
    })
  );
}
// A classic script also works with file URLs, without a server or fetch.
writeFileSync(
  `${dir}/annotations.js`,
  `globalThis.voiceAnnotations = {\n${Object.entries(index)
    .map(
      ([id, value]) =>
        `${JSON.stringify(id)}:${JSON.stringify(value).replaceAll(
          '{"text":',
          '\n{"text":'
        )}`
    )
    .join(',\n')}\n};\n`
);
