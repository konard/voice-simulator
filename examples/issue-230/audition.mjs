// Blinded comparison of the exact narrator takes in the download table.
// Prepare matched-bandwidth copies locally, leaving the archives untouched.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeWav, encodeWav } from '../../src/audio/wav.js';
import { resample } from '../../src/audio/resample.js';
import { presetHeadConfig } from '../../src/head-config.js';
import { synthesize } from '../../src/synthesize.js';
import {
  buildStimuli,
  configSource,
  pinkNoise,
  scaleToRms,
  STIMULUS,
  TEST_DIR,
  VOLUME_SECONDS,
} from '../../scripts/listening-test.mjs';
import { boundaries } from '../../experiments/issue-230-boundaries.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const rate = 16000;
const transfer = 'experiments/out/230/narration/transfer';
const prompts = ['LJ001-0005', 'LJ001-0006', 'LJ001-0007'];

function copyPage(out, config) {
  for (const file of ['index.html', 'app.js', 'styles.css']) {
    copyFileSync(join(TEST_DIR, file), join(out, file));
  }
  return config;
}

export function identityStudy() {
  return {
    id: 'issue-230-identity-en',
    title: 'English speaker comparison',
    instructions:
      'Use headphones in a quiet room and enter your native language. Listen to the reference before rating the four clips. The words will be different. Rate how much each voice sounds like the reference speaker, regardless of audio quality.',
    volume: 'volume.wav',
    trials: prompts.map((_, i) => ({
      id: `take-${i}`,
      type: 'mushra',
      rating: 'speaker',
      reference: `prompt-${i}.wav`,
      conditions: {
        reference: `take-${i}-0.wav`,
        stock: `take-${i}-1.wav`,
        articulated: `take-${i}-2.wav`,
        narrated: `take-${i}-3.wav`,
      },
    })),
  };
}

// Limit all versions to the bandwidth of the archived reader WAVs.
function save(out, file, { samples, sampleRate }) {
  const limited = resample(samples, sampleRate, rate);
  const scaled = scaleToRms(resample(limited, rate, STIMULUS.sampleRate));
  if (scaled.some((v) => !Number.isFinite(v) || Math.abs(v) >= 1)) {
    throw new Error(`Invalid stimulus level: ${file}`);
  }
  writeFileSync(join(out, file), encodeWav(scaled, STIMULUS.sampleRate));
}

export function identityTrial(out, i, row) {
  const id = `LJ001-010${i + 1}`;
  if (row?.id !== id || !row.text) {
    throw new Error(`Expected the transfer transcript for ${id}`);
  }
  const trial = identityStudy().trials[i];
  const folder = i === 0 ? data : transfer;
  const read = (dir, name) => decodeWav(readFileSync(join(dir, `${name}.wav`)));
  save(out, trial.reference, read(data, prompts[i]));
  const { reference, stock, articulated, narrated } = trial.conditions;
  save(out, reference, read(folder, id));
  save(
    out,
    stock,
    synthesize(row.text, {
      head: presetHeadConfig('female'),
      lang: 'en',
      tier: 'wideband',
      engine: 'js',
      seed: 1,
    })
  );
  save(out, articulated, read(folder, `${id}-articulated`));
  save(out, narrated, read(folder, `${id}-narrated`));
}

function identity(out) {
  const rows = JSON.parse(
    readFileSync(join(transfer, 'bookbot-transfer.json'))
  );
  const config = identityStudy();
  mkdirSync(out, { recursive: true });
  config.trials.forEach((_, i) => identityTrial(out, i, rows[i]));
  save(out, config.volume, {
    samples: pinkNoise(VOLUME_SECONDS, rate),
    sampleRate: rate,
  });
  writeFileSync(join(out, 'config.js'), configSource(config));
  return copyPage(out, config);
}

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
  return copyPage(out, config);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const speaker = process.argv[2] === '--identity';
  const dir = join('experiments/out/230', speaker ? 'identity' : 'guided');
  const config = speaker ? identity(dir) : audition(dir);
  console.log(dir, config.trials.length, 'trials');
}
