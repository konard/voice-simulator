// Can nine pooled spectra and three pitch controls for /b ʊ k/ transfer
// between contexts? Calibrate on the final occurrence. Render everything
// before accessing the recording with the word inside the phrase.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { resample } from '../src/audio/resample.js';
import { prepareUtterance } from '../src/synthesize.js';
import { renderPlan } from '../src/acoustics/voice.js';
import { loadVoice } from '../src/voice-file.js';
import { warpPlan, groupPhones, sampleTrack } from '../src/session/warp.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { energy } from '../examples/issue-230/response.mjs';
import { shapeGesture } from '../examples/issue-230/envelope.mjs';
import {
  readInStudio,
  sourceSettings,
} from '../examples/issue-230/resonances.mjs';
import { relativeError } from './issue-230-levels.mjs';
import { boundaries } from './issue-230-boundaries.mjs';

const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const data = 'dev/log/issues/230/pulls/231/data';
const sampleRate = 16000;
const labels = boundaries();
function word(id) {
  const { start, end } = labels[id].flat().find((w) => /^book\b/i.test(w.text));
  const input = decodeWav(readFileSync(`${data}/${id}.wav`));
  return {
    samples: resample(input.samples, input.sampleRate, sampleRate).slice(
      start * 16,
      end * 16
    ),
    sampleRate,
  };
}

const training = word('LJ001-0004');
// Approximate release and closure from the 10 ms energy and pitch tracks.
// Each gesture has three consecutive regions with averaged levels (dB).
const edges = [0, 0.11, 0.3, 0.46];
const centres = Array.from({ length: 65 }, (_, i) => 125 * i);
const bands = energy(training.samples, centres);
const ipa = ['b', 'ʊ', 'k'];
const table = {};
for (const [j, key] of ipa.entries()) {
  const start = edges[j],
    span = edges[j + 1] - start;
  table[key] = [0, 1, 2].map((stage) => {
    const group = bands.filter(
      (_, i) => Math.floor(((i * 0.01 + 0.0125 - start) * 3) / span) === stage
    );
    assert.ok(group.length);
    return centres.map((_, k) =>
      Math.round(group.reduce((s, v) => s + v[k], 0) / group.length)
    );
  });
}
const targets = { centres, table };
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const pooled = JSON.parse(readFileSync('examples/issue-230/envelopes.json'));
const controls = {
  lang: 'en',
  head: { ...head, ...sourceSettings },
  engine: 'js',
  tier: 'wideband',
  sampleRate,
};
const { plan: plain, renderOptions } = prepareUtterance('book', controls);
assert.deepEqual(
  groupPhones(plain.segments).map((p) => p.token.base),
  ipa
);
const plan = warpPlan(
  plain,
  ipa.map((_, i) => ({ start: edges[i], end: edges[i + 1] })),
  { byIndex: true, clamp: false }
);
for (let i = 0; i < plan.frameCount; i++) {
  const t = i / plan.frameRate;
  plan.channels.f0[i] = sampleTrack([220, 252, 233], (t - 0.11) / 0.09);
}
const draft = { plan, samples: renderPlan(plan, renderOptions), sampleRate };
const original = readInStudio('book', head, pooled);
const { start, end } = original.timeline.words[0];
const variants = {
  reader: {
    sampleRate,
    samples: original.samples.slice(
      Math.round(start * sampleRate),
      Math.round(end * sampleRate)
    ),
  },
  timed: draft,
  pooled: shapeGesture(draft, pooled, 0.8, 3),
};
let audio = draft;
for (let n = 1; n <= 16; n++) {
  audio = shapeGesture({ ...audio, plan }, targets, 0.9, 0);
  if ([1, 2, 4, 8, 16].includes(n)) {
    variants[`stages${n}`] = audio;
  }
}
const test = word('LJ001-0007');
for (const [label, signal] of Object.entries(variants)) {
  writeFileSync(
    `${out}/book-${label}.wav`,
    encodeWav(signal.samples, sampleRate)
  );
  for (const [id, ref] of Object.entries({ training, test })) {
    const { lsd, mcd, f0 } = compareRecordings(ref, signal, {
      formants: false,
    });
    console.log(
      JSON.stringify({
        id,
        label,
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        error: relativeError(ref, signal),
      })
    );
  }
}
