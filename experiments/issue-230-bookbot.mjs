// Frozen settings. Evaluate the first four book excerpts after fitting on
// LJ037-0171. Read the reference only after the text-only passes have run.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { presetHeadConfig } from '../src/head-config.js';
import { loadVoice } from '../src/voice-file.js';
import { synthesize } from '../src/synthesize.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { copyRecording } from '../src/session/copy.js';
import { renderScore } from '../src/session/score.js';
import { applyReaderResponse } from '../examples/issue-230/response.mjs';
import { relativeError } from './issue-230-levels.mjs';

const base = 'dev/log/issues/230/pulls/231/data';
const output = 'experiments/out/230';
mkdirSync(output, { recursive: true });
const voice = readFileSync('examples/issue-230/reader.json', 'utf8');
const { head } = loadVoice(voice);
const table = JSON.parse(readFileSync('examples/issue-230/phones.json'));
const rows = JSON.parse(readFileSync(`${base}/bookbot.json`));
const settings = { tier: 'wideband', engine: 'js' };
const summary = new Map();
for (const { id, text } of rows) {
  const render = (config) =>
    synthesize(text, { ...settings, lang: 'en', head: config });
  const stock = render(presetHeadConfig('female'));
  const reader = applyReaderResponse(render(head), table);
  const reference = decodeWav(readFileSync(`${base}/${id}.wav`));
  const matched = copyRecording(reference.samples, reference.sampleRate, {
    ...settings,
    voice,
    transcript: text,
    languages: ['en'],
    matchSpectrum: true,
  });
  const plain = renderScore(
    { ...matched.score, spectrum: undefined },
    settings
  );
  for (const [label, test] of Object.entries({
    stock,
    reader,
    plain,
    matched,
  })) {
    const { lsd, mcd, f0, timing } = compareRecordings(reference, test, {
      formants: false,
    });
    const metrics = {
      lsd,
      mcd,
      f0: f0.rmseCents,
      vde: f0.vde,
      relativeError: relativeError(reference, test),
      timing: timing.rmsSeconds,
    };
    console.log(JSON.stringify({ id, label, ...metrics }));
    const mean = summary.get(label) ?? {};
    for (const [key, value] of Object.entries(metrics)) {
      if (!Number.isFinite(value)) {
        throw new Error(`Missing ${id} ${label} ${key}`);
      }
      mean[key] = (mean[key] ?? 0) + value / rows.length;
    }
    summary.set(label, mean);
    if (id === 'LJ001-0002') {
      writeFileSync(
        `${output}/${id}-${label}.wav`,
        encodeWav(test.samples, test.sampleRate)
      );
    }
  }
}
for (const [label, mean] of summary) {
  console.log(JSON.stringify({ id: 'mean', label, ...mean }));
}
