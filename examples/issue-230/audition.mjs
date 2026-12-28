// Blinded comparison of the exact narrator takes in the download table.
// Prepare matched-bandwidth copies locally, leaving the archives untouched.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeWav, encodeWav } from '../../src/audio/wav.js';
import { resample } from '../../src/audio/resample.js';
import { buildStimuli, TEST_DIR } from '../../scripts/listening-test.mjs';
import { boundaries } from '../../experiments/issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const rate = 16000;

export function audition(out) {
  const clips = boundaries();
  const words = (id) =>
    clips[id]
      .flat()
      .map((w) => w.text)
      .join(' ');
  const takes = [
    ['LJ001-0004-book-0.19', 'book'],
    ['LJ001-0007-book-0.19', 'book'],
    ['known', 'The examination and test'],
    ['LJ001-0002', words('LJ001-0002')],
    ['LJ001-0009', words('LJ001-0009')],
  ];
  const inputs = join(out, 'inputs');
  mkdirSync(inputs, { recursive: true });
  const sentences = [];
  for (const [i, [base, text]] of takes.entries()) {
    const reference = `take-${i}.wav`;
    const file = `${base}${i < 3 ? '-reference' : ''}.wav`;
    const audio = decodeWav(readFileSync(join(data, file)));
    writeFileSync(
      join(inputs, reference),
      encodeWav(resample(audio.samples, audio.sampleRate, rate), rate)
    );
    const fitted = resolve(data, `${base}-paths.wav`);
    const dry = resolve(data, `${base}-${i < 2 ? '0' : 'plain'}.wav`);
    const common = { lang: 'en', text, reference };
    sentences.push(
      { ...common, id: `rating-${i}`, type: 'mushra', extra: { dry, fitted } },
      { ...common, id: `match-${i}`, type: 'abx', extra: { fitted } }
    );
  }
  const config = buildStimuli(
    {
      id: 'issue-230-guided-en',
      title: 'English listening comparison',
      instructions:
        'Use headphones in a quiet room. For each rating, judge how closely each sound matches the reference. In matching trials decide whether X matches A or B.',
      dir: inputs,
      sentences,
    },
    out,
    (line) => {
      if (line.startsWith('warning')) {
        throw new Error(line);
      }
    }
  );
  for (const file of ['index.html', 'app.js', 'styles.css']) {
    copyFileSync(join(TEST_DIR, file), join(out, file));
  }
  return config;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dir = 'experiments/out/230/guided';
  console.log(dir, audition(dir).trials.length, 'trials');
}
