// Calibrate one coarse, stationary response per IPA base on the training text.
// The second sentence gets only the table and its own planned articulation.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { mfcc, METRIC_DEFAULTS } from '../src/metrics/spectrum.js';
import { dtw } from '../src/metrics/dtw.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { loadVoice } from '../src/voice-file.js';
import { synthesize } from '../src/synthesize.js';
import {
  applyReaderResponse,
  lookup,
  energy,
} from '../examples/issue-230/response.mjs';
import { relativeError } from './issue-230-levels.mjs';
const base = 'dev/log/issues/230/pulls/231/data';
const output = 'experiments/out/230';
mkdirSync(output, { recursive: true });
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const rows = JSON.parse(readFileSync(`${base}/speech.json`));
const centres = [
  0, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6500, 8000,
];
function calibrate(audio, reference) {
  const key = lookup(audio);
  const target = resample(reference.samples, reference.sampleRate, 16000);
  const a = energy(audio.samples, centres);
  const b = energy(target, centres);
  const { path } = dtw(mfcc(audio.samples, 16000), mfcc(target, 16000));
  const groups = new Map();
  const targets = {};
  for (const [i, j] of path) {
    const phone = key(i * METRIC_DEFAULTS.hop + METRIC_DEFAULTS.window / 2);
    if (!phone) {
      continue;
    }
    if (!groups.has(phone)) {
      groups.set(phone, []);
      targets[phone] = centres.map(() => 0);
    }
    for (let k = 0; k < centres.length; k++) {
      targets[phone][k] += b[j][k];
    }
    groups.get(phone).push(a[i].map((v, k) => b[j][k] - v));
  }
  for (const [phone, values] of groups) {
    targets[phone] = targets[phone].map((sum) =>
      Math.round(sum / values.length)
    );
  }
  const table = Object.fromEntries(
    [...groups].map(([phone, values]) => [
      phone,
      centres.map((_, k) =>
        Math.round(
          values.reduce(
            (sum, v) => sum + Math.min(18, Math.max(-18, v[k])),
            0
          ) /
            (4 + values.length)
        )
      ),
    ])
  );
  return { centres, table, targets, source: 'LJ037-0171' };
}
const short = process.argv.includes('--short');
const candidates = short
  ? [0, 0.5, 1, 1.5].map((strength) => ({ strength, balance: 0, span: 1 }))
  : [0, 0.25, 0.5, 0.75, 1].map((balance) => ({
      strength: 1.5,
      balance,
      span: 2,
    }));
let parameters, best;
for (const { id, text, role } of rows) {
  const audio = synthesize(text, {
    head,
    tier: 'wideband',
    lang: 'en',
    engine: 'js',
  });
  const reference = decodeWav(readFileSync(`${base}/${id}.wav`));
  if (role === 'calibration') {
    parameters = calibrate(audio, reference);
  }
  for (const settings of role === 'calibration'
    ? candidates
    : [best.settings]) {
    const { strength, balance, span } = settings;
    const test = applyReaderResponse(audio, { ...parameters, ...settings });
    const { lsd, mcd, f0 } = compareRecordings(reference, test, {
      formants: false,
    });
    const cost = lsd + mcd / 10 + f0.rmseCents / 500;
    console.log(
      JSON.stringify({
        id,
        strength,
        balance,
        span,
        lsd,
        mcd,
        f0: f0.rmseCents,
        cost,
        relativeError: relativeError(reference, test),
      })
    );
    if (role === 'calibration' && (!best || cost < best.cost)) {
      best = { settings, cost };
    }
    if (settings === best.settings) {
      writeFileSync(
        `${output}/${id}-phones.wav`,
        encodeWav(test.samples, test.sampleRate)
      );
    }
  }
}
writeFileSync(
  `${output}/phones.json`,
  JSON.stringify({
    ...parameters,
    ...best.settings,
    targets: best.settings.balance ? parameters.targets : undefined,
  })
);
