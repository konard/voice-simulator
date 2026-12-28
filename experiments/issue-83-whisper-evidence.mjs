/** Compare periodic voiced spans to inferred whispery labels. Unlicense. */
import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadGolden } from '../tests/helpers/golden.js';
import { resample } from '../src/audio/resample.js';
import { recognizeModes } from '../src/recognition/modes.js';
import { render } from '../tests/helpers/recognition-modes.js';
import { loadVoice } from '../src/voice-file.js';
import {
  yinPitch,
  createYinWorkspace,
} from '../src/analysis/voice-features.js';
const rate = 8000;
function inspect(data, score, voice) {
  const samples = resample(data.samples, data.sampleRate, rate);
  const buffer = createYinWorkspace(rate);
  // A saved score supplies word spans only. This second analysis cannot
  // reproduce the original phonation labels derived with phone timing.
  let trace;
  const r = recognizeModes(
    samples,
    rate,
    { words: score.words, ipa: score.ipa },
    {
      voice,
      trace: (e) => {
        if (e.stage === 'words') {
          trace = e;
        }
      },
    }
  );
  const { baseline, features, labels } = trace;
  console.log(
    'base',
    baseline.hnr.toFixed(2),
    baseline.cpp.toFixed(2),
    r.modes.map((m) => m.notation)
  );
  for (const [i, w] of features.entries()) {
    let best = 1,
      count = 0,
      run = 0;
    for (let j = Math.round(w.start * rate); j + 320 <= w.end * rate; j += 80) {
      const p = yinPitch(samples, j, 320, rate, buffer);
      best = Math.min(best, p.aperiodicity);
      run = p.aperiodicity < 0.1 ? run + 1 : 0;
      count = Math.max(count, run);
    }
    console.log(
      score.words[i].text,
      labels[i].quality?.notation ?? '-',
      ...[w.voiced, w.wordVoiced, w.hnr, w.cpp, w.pitch, best, count].map((x) =>
        x.toFixed(2)
      )
    );
  }
}
for (const file of process.argv.slice(2)) {
  const score = JSON.parse(readFileSync(file, 'utf8'));
  const id = basename(file).split('-score.json')[0];
  console.log(id);
  inspect(
    loadGolden().find((x) => x.id === id),
    score,
    loadVoice(score.voice).head
  );
}
for (const label of [null, 'Ṿ']) {
  const data = render('en', label);
  console.log('synthetic', label);
  inspect(data, { words: data.timeline.words, ipa: data.ipa }, data.head);
}
