// Experiment with a smooth formant envelope for the English reader (#230).
// Frequency and level assumptions below are controls, not listener results.
import { utteranceTimeline } from '../../src/articulation/timeline.js';
import { resample } from '../../src/audio/resample.js';
import { applyReaderResponse } from './response.mjs';
import { HILLENBRAND } from '../../src/articulation/vowel-norms.js';
import { groupPhones } from '../../src/session/warp.js';
import { powerFrames } from '../../src/metrics/spectrum.js';
import { applySpectrum } from '../../src/session/copy-spectrum.js';
import { prepareUtterance, finishSynthesis } from '../../src/synthesize.js';
import { renderPlan } from '../../src/acoustics/voice.js';
import { shapeGesture } from './envelope.mjs';
import { retime, drive, inStudio } from './layers.mjs';
import {
  phrasePitch,
  readerPhrase,
  narrativePlan,
  narrativePitch,
} from './phrasing.mjs';
// The measured female means anchor the English vowels. Other centre
// frequencies (Hz), widths and levels (dB of windowed FFT power) are
// approximate design parameters for this voice. See issue 230 case study.
const phones = {
  ...HILLENBRAND.female,
  ə: [570, 1650, 2900],
  a: [900, 1650, 2900],
  ɚ: HILLENBRAND.female.ɝ,
  ɹ: [430, 1400, 1820],
  w: [330, 770, 2400],
  j: [300, 2830, 3500],
  l: [400, 1150, 3000],
  m: [270, 1100, 2450],
  n: [270, 1800, 3000],
  ŋ: [280, 2200, 2850],
};
// Approximate resonant peak in power, with rolloff on both sides.
const pole = (hz, centre, halfWidth, db) =>
  10 ** (db / 10) / (1 + ((hz - centre) / halfWidth) ** 2) ** 2;

function target({ token, start, end }, time, hz) {
  const { base, stress } = token;
  const f = phones[base];
  if (Array.isArray(f)) {
    const nasal = 'mnŋ'.includes(base);
    const level = nasal ? -6 : token.kind === 'vowel' ? (stress ? 1 : -3) : -5;
    return (
      level +
      10 *
        Math.log10(
          pole(hz, 200, 130, 17) +
            pole(hz, f[0], 170, 26) +
            pole(hz, f[1], 180, nasal ? -4 : 14) +
            pole(hz, f[2], 230, nasal ? -8 : 9) +
            pole(hz, 4180, 350, -1) +
            pole(hz, 5100, 480, -6) +
            0.004
        )
    );
  }
  return consonant(token, (time - start) / (end - start), hz);
}

function consonant(token, progress, hz) {
  const { base, voiced } = token;
  const stop = 'ptkbdɡɾ'.includes(base);
  const closed = stop && progress < 0.53;
  const peak = 'sz'.includes(base)
    ? 6200
    : 'ʃʒ'.includes(base) || token.affricate
      ? 3800
      : 'kɡ'.includes(base)
        ? 2200
        : 4800;
  const db = closed
    ? -32
    : token.affricate || 'szʃʒ'.includes(base)
      ? 14
      : stop
        ? 5
        : 1;
  return (
    10 *
    Math.log10(
      (voiced ? pole(hz, 220, 105, closed ? 6 : 14) : 0) +
        pole(hz, peak, 1350, db) +
        0.0002
    )
  );
}

function shape(audio, strength) {
  const { samples, sampleRate, plan } = audio;
  const curve = groupPhones(plan.segments);
  const padded = new Float32Array(samples.length + 512);
  padded.set(samples, 256);
  const frames = powerFrames(padded, 16000, { window: 0.032, hop: 0.008 });
  // Match band power over 250 Hz so individual harmonics keep their contrast.
  let first = 0;
  const gains = frames.map((frame, i) => {
    const t = i * 0.008;
    // Crossfade adjacent targets over the 28 ms before and after each edge.
    while (first < curve.length && curve[first].end + 0.028 <= t) {
      first++;
    }
    let last = first;
    while (last < curve.length && curve[last].start - 0.028 < t) {
      last++;
    }
    const local = curve.slice(first, last);
    return Array.from({ length: 129 }, (_, k) => {
      let goal = 0,
        weight = 0;
      for (const p of local) {
        const d = Math.max(0, p.start - t, t - p.end);
        const w = 1 - d / 0.028;
        goal += w * target(p, t, 62.5 * k);
        weight += w;
      }
      let power = 1e-7;
      for (
        let j = Math.max(0, 2 * k - 4);
        j <= Math.min(frame.length - 1, 2 * k + 4);
        j++
      ) {
        power += frame[j];
      }
      const db =
        weight > 0 ? strength * (goal / weight - 10 * Math.log10(power)) : 0;
      return Math.round(Math.max(-32, Math.min(32, db)));
    });
  });
  return {
    sampleRate,
    samples: applySpectrum(samples, sampleRate, { rate: sampleRate, gains }),
  };
}
// Same head with a different source setting, selected on LJ037-0171.
export const sourceSettings = {
  tenseness: 0.72,
  breathiness: 0.31,
  glottalChink: 0.5,
  aspirationLevel: 1.2,
  accentStrength: 1.25,
};

export function readWithResonances(
  text,
  head,
  table,
  {
    adjustments = sourceSettings,
    strength = 0.55,
    correction = 1,
    oversample = true,
    phrasing,
    narration,
    physics,
    source,
    interaction,
    subglottal,
    blockSize,
    timing,
    breathing,
    distance,
  } = {}
) {
  const prepared = prepareUtterance(text, {
    head: { ...head, ...adjustments },
    lang: 'en',
    tier: 'wideband',
    engine: 'js',
    physics,
    source,
    interaction,
    subglottal,
    blockSize,
    ...(oversample ? { sampleRate: 24000, bandLimit: 10000 } : {}),
  });
  if (narration) {
    prepared.plan = narrativePlan(prepared);
  }
  if (timing) {
    prepared.plan = retime(prepared.plan);
  }
  if (phrasing) {
    phrasePitch(prepared.plan, phrasing);
  }
  if (breathing) {
    drive(prepared.plan);
  }
  if (narration) {
    narrativePitch(prepared.plan);
  }
  const draft = finishSynthesis(
    prepared,
    renderPlan(prepared.plan, prepared.renderOptions),
    {}
  );
  // Keep the waveguide's low-pass transition above the 16 kHz analysis band.
  const audio = oversample
    ? {
        plan: draft.plan,
        samples: resample(draft.samples, draft.sampleRate, 16000),
        sampleRate: 16000,
      }
    : draft;
  const shaped = {
    ...shape(audio, strength),
    plan: draft.plan,
    words: draft.words,
    ipa: prepared.ipa,
  };
  const filtered = correction
    ? applyReaderResponse(shaped, { ...table, strength: correction })
    : shaped;
  return distance ? inStudio(filtered, distance) : filtered;
}

// Chosen on LJ001-0002 and LJ037-0171. The room and pitch range are
// design choices for this example, not an estimate of the narrator's room.
export const widePhrase = { base: 192, onset: 5.4, fall: 1.6, accent: 0.55 };
export function readInStudio(text, head, envelopes, phrasing = readerPhrase) {
  const draft = readWithResonances(text, head, undefined, {
    correction: 0,
    strength: 0.25,
    phrasing,
    breathing: true,
  });
  return {
    ...inStudio(shapeGesture(draft, envelopes, 0.8, 3), 20),
    timeline: utteranceTimeline(draft.plan, {
      words: draft.words,
      language: 'en',
    }),
  };
}
