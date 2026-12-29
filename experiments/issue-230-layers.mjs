// Hold the planned words, pitch and filtering constant. Change the source
// and the pressure feedback paths independently before measuring the room.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  readWithResonances,
  sourceSettings,
  readInStudio,
  widePhrase,
} from '../examples/issue-230/resonances.mjs';
import { shapeGesture } from '../examples/issue-230/envelope.mjs';
import { inStudio } from '../examples/issue-230/layers.mjs';
import { readerPhrase } from '../examples/issue-230/phrasing.mjs';
import { loadVoice } from '../src/voice-file.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { relativeError, report } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230';
mkdirSync(out, { recursive: true });
const read = (name) => JSON.parse(readFileSync(`${data}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const table = JSON.parse(
  readFileSync('examples/issue-230/phrased-phones.json')
);
const held = process.argv.includes('--held');
const rows = held
  ? [
      ...read('bookbot-held'),
      {
        id: 'Apollo',
        text: 'It would once again carry a boilerplate Apollo Command and Service Module.',
      },
    ]
  : [read('bookbot')[1], read('speech')[0]];
// Compare the spread of 10 ms RMS levels and the 95th percentile of the
// change between successive frames. Ignore leading/trailing silence.
function dynamics({ samples, sampleRate }) {
  const width = Math.round(sampleRate * 0.01);
  const levels = [];
  for (let i = 0; i + width <= samples.length; i += width) {
    let power = 0;
    for (let k = i; k < i + width; k++) {
      power += samples[k] ** 2;
    }
    levels.push(10 * Math.log10(1e-12 + power / width));
  }
  const percentile = (x, p) =>
    x.slice().sort((a, b) => a - b)[Math.floor(p * x.length)];
  const loud = percentile(levels, 0.95);
  const floor = loud - 40;
  const active = levels
    .slice(
      levels.findIndex((v) => v > floor),
      levels.findLastIndex((v) => v > floor) + 1
    )
    .map((v) => Math.max(floor, v));
  const jumps = active.slice(1).map((v, i) => Math.abs(v - active[i]));
  return {
    span: loud - percentile(active, 0.1),
    jump: percentile(jumps, 0.95),
  };
}
function measure(id, label, ref, audio) {
  const { lsd, mcd, f0, timing } = compareRecordings(ref, audio, {
    formants: false,
  });
  console.log(
    JSON.stringify({
      id,
      label,
      lsd,
      mcd,
      f0: f0.rmseCents,
      correlation: f0.correlation,
      vde: f0.vde,
      timing: timing.rmsSeconds,
      error: relativeError(ref, audio),
      ...dynamics(audio),
      ...report(audio),
    })
  );
  writeFileSync(
    `${out}/${id}-${label}.wav`,
    encodeWav(audio.samples, audio.sampleRate)
  );
}
const coupled = { source: 'folds', interaction: true, subglottal: true };
const effort = { breathing: true };
const studio = { ...effort, distance: 30 };
const variants = process.argv.includes('--breath')
  ? {
      effort,
      timing: { timing: true },
      studio,
      near: { ...effort, distance: 15 },
      far: { ...effort, distance: 50 },
      layered: { ...studio, timing: true },
      physical: { ...studio, timing: true, ...coupled },
    }
  : {
      lf: {},
      fine: { blockSize: 8 },
      free: { source: 'folds' },
      tract: { ...coupled, subglottal: false },
      coupled,
      smooth: { ...coupled, blockSize: 8 },
    };
for (const { id, text } of rows) {
  const ref = decodeWav(
    readFileSync(id === 'Apollo' ? `${out}/apollo.wav` : `${data}/${id}.wav`)
  );
  console.log(
    JSON.stringify({ id, label: 'ref', ...dynamics(ref), ...report(ref) })
  );
  if (process.argv.includes('--repeat')) {
    // Use only pooled IPA measurements here. No utterance-specific gains.
    const envelopes = JSON.parse(
      readFileSync('examples/issue-230/envelopes.json')
    );
    const draft = readWithResonances(text, head, undefined, {
      correction: 0,
      strength: 0.25,
      phrasing: readerPhrase,
      breathing: true,
    });
    let frame = draft;
    for (let i = 1; i <= 8; i++) {
      const filtered = shapeGesture(frame, envelopes, 0.8, 3);
      if ([1, 2, 4, 8].includes(i)) {
        measure(id, `repeat${i}`, ref, inStudio(filtered, 20));
      }
      frame = { ...filtered, plan: draft.plan };
    }
    continue;
  }
  if (held || process.argv.includes('--selected')) {
    const envelopes = JSON.parse(
      readFileSync('examples/issue-230/envelopes.json')
    );
    if (process.argv.includes('--fitted')) {
      measure(
        id,
        'fitted',
        ref,
        readInStudio(text, head, envelopes, readerPhrase)
      );
    } else {
      measure(
        id,
        'layers',
        ref,
        readInStudio(text, head, envelopes, widePhrase)
      );
    }
    continue;
  }
  if (process.argv.includes('--dynamics')) {
    const envelopes = JSON.parse(readFileSync(`${out}/envelopes.json`));
    for (const [label, opts] of Object.entries({
      wide: {},
      lean: { strength: 0.25 },
      direct: { strength: 0 },
      full: { accent: 0.7, fall: 2.6, onset: 6.5 },
      quick: { timing: true },
      light: {
        adjustments: {
          ...sourceSettings,
          jitter: 0.65,
          shimmer: 4,
          glottalChink: 1.2,
          tenseness: 0.67,
          breathiness: 0.34,
        },
      },
    })) {
      const { accent = 0.55, fall = 1.6, onset = 5.4, ...config } = opts;
      const audio = readWithResonances(text, head, table, {
        phrasing: { base: 192, accent, fall, onset },
        correction: 0,
        breathing: true,
        ...config,
      });
      const changed = shapeGesture(audio, envelopes, 0.8, 3);
      measure(id, label, ref, changed);
      measure(id, `${label}studio`, ref, inStudio(changed, 20));
    }
    continue;
  }
  if (process.argv.includes('--pulse')) {
    const envelopes = JSON.parse(readFileSync(`${out}/envelopes.json`));
    const lax = {
      ...sourceSettings,
      tenseness: 0.62,
      breathiness: 0.42,
      glottalChink: 2,
      jitter: 0.8,
      shimmer: 4,
    };
    const contour = widePhrase;
    for (const [label, opts] of Object.entries({
      bright: {},
      soft: { adjustments: lax },
      open: { adjustments: { ...lax, glottalChink: 4, breathiness: 0.56 } },
      range: { phrasing: contour },
      mixed: { phrasing: contour, adjustments: lax },
      crisp: {
        phrasing: contour,
        adjustments: { ...lax, coarticulation: 0.8, articulationSpeed: 1.5 },
      },
    })) {
      const audio = readWithResonances(text, head, table, {
        phrasing: readerPhrase,
        correction: 0,
        breathing: true,
        ...opts,
      });
      measure(
        id,
        label,
        ref,
        inStudio(shapeGesture(audio, envelopes, 0.75, 7), 30)
      );
    }
    continue;
  }
  if (process.argv.includes('--envelope')) {
    const envelopes = JSON.parse(readFileSync(`${out}/envelopes.json`));
    for (const [kind, source] of Object.entries({ lf: {}, folds: coupled })) {
      const audio = readWithResonances(text, head, table, {
        phrasing: readerPhrase,
        correction: 0,
        breathing: true,
        ...source,
      });
      for (const strength of [0.5, 0.75, 1]) {
        const changed = shapeGesture(audio, envelopes, strength);
        measure(id, kind + strength, ref, changed);
        measure(id, `${kind + strength}room`, ref, inStudio(changed, 30));
      }
    }
    continue;
  }
  for (const [label, opts] of Object.entries(variants)) {
    const audio = readWithResonances(text, head, table, {
      phrasing: readerPhrase,
      correction: table.strength,
      ...opts,
    });
    measure(id, label, ref, audio);
  }
}
