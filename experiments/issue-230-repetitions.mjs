// How close can one isolated word be to two different readings?
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resample } from '../src/audio/resample.js';
import { decodeWav } from '../src/audio/wav.js';
import { originalReader } from './issue-230-boundaries.mjs';
import { relativeError } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const rate = 16000;
function read(name) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${data}/${name}`));
  return resample(samples, sampleRate, rate);
}

// For nonzero targets x and y the triangle inequality gives a lower
// bound on max(relativeError(x,p), relativeError(y,p)) for any p.
// The point dividing xy in the ratio ||x||:||y|| attains the bound.
export function bestCommonError(x, y) {
  let a = 0,
    b = 0,
    d = 0;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const left = x[i] ?? 0,
      right = y[i] ?? 0;
    a += left ** 2;
    b += right ** 2;
    d += (left - right) ** 2;
  }
  if (!a || !b) {
    throw new RangeError('Relative error requires two non-silent readings');
  }
  return Math.sqrt(d) / (Math.sqrt(a) + Math.sqrt(b));
}

function readings() {
  const index = JSON.parse(
    readFileSync(`${data}/annotations/annotations.js`, 'utf8')
      .trim()
      .slice('globalThis.voiceAnnotations = '.length, -1)
  );
  const groups = new Map();
  for (const [id, clip] of Object.entries(index)) {
    // Preserve the original ten-passage bounds for comparison.
    if (!originalReader(id)) {
      continue;
    }
    const audio = read(clip.original);
    const render = read(clip.simulation);
    for (const { words } of clip.phrases) {
      for (const [i, word] of words.entries()) {
        for (const length of [1, 3]) {
          const last = words[i + length - 1];
          if (!last) {
            continue;
          }
          const key = words
            .slice(i, i + length)
            .map((w) => w.text.toLowerCase().replace(/[.,!]/gu, ''))
            .join(' ');
          const cut = (samples, side) =>
            samples.subarray(word[side].start * 16, last[side].end * 16);
          const samples = cut(audio, 'reference');
          const list = groups.get(key) ?? [];
          list.push({
            id,
            time: word.reference.start,
            samples,
            textError: error(samples, cut(render, 'model')),
          });
          groups.set(key, list);
        }
      }
    }
  }
  return groups;
}

const error = (x, y) =>
  relativeError(
    { samples: x, sampleRate: rate },
    { samples: y, sampleRate: rate }
  );
const position = ({ id, time }) => `${id}@${time}ms`;
const fixed = (x) => x.toFixed(5);

function compare() {
  const groups = readings();
  const bounds = [];
  let repeated = 0;
  console.log(
    'word | take 1 | take 2 | best common relative error | take 1 vs own text render | take 2 vs own text render'
  );
  for (const [word, list] of groups) {
    if (list.length < 2) {
      continue;
    }
    const phrase = word.includes(' ');
    if (!phrase) {
      repeated++;
    }
    for (const [i, x] of list.entries()) {
      for (const y of list.slice(i + 1)) {
        const bound = bestCommonError(x.samples, y.samples);
        if (!phrase) {
          bounds.push(bound);
        }
        console.log(
          [
            word,
            position(x),
            position(y),
            fixed(bound),
            fixed(x.textError),
            fixed(y.textError),
          ].join(' | ')
        );
      }
    }
  }
  bounds.sort((a, b) => a - b);
  const median =
    (bounds[Math.floor((bounds.length - 1) / 2)] +
      bounds[Math.floor(bounds.length / 2)]) /
    2;
  console.log({
    repeated,
    pairs: bounds.length,
    min: bounds[0],
    median,
    max: bounds.at(-1),
    withinOnePercent: bounds.filter((b) => b <= 0.01).length,
  });
  const book = read('book-reader.wav');
  for (const take of groups.get('book')) {
    console.log('book-reader.wav', position(take), error(take.samples, book));
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  compare();
}
