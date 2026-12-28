// Text-only English reader experiment. Levels are design offsets in dB.
import { utteranceTimeline } from '../../src/articulation/timeline.js';
import { HILLENBRAND } from '../../src/articulation/vowel-norms.js';
import { readWithResonances, sourceSettings } from './resonances.mjs';
import { shapeGesture } from './envelope.mjs';
import { inStudio } from './layers.mjs';

// These English phones have no row in the pooled calibration data.
const substitutes = { j: 'i', θ: 'f', ʒ: 'ʃ' };
export function profiles(phone) {
  const { token, parts } = phone;
  // The planner represents an affricate by a single token whose base
  // only names the stop. The two segments carry the actual timing.
  if (token.affricate) {
    return parts.map((part, i) => {
      const base = i ? token.affricate.fricative : token.affricate.stop;
      return { ...part, profile: substitutes[base] ?? base, closure: i === 0 };
    });
  }
  return [{ ...phone, profile: substitutes[token.base] ?? token.base }];
}

const clamp = (x) => Math.min(1, Math.max(0, x));
function adjust(phone, time, band) {
  const { token, start, end, parts, profile, closure } = phone;
  const hz = 125 * band;
  const progress = clamp((time - start) / (end - start));
  // Reduce the excess fundamental and restore upper-band energy.
  let db = -5 * clamp((400 - hz) / 200) + 2 * clamp((hz - 1000) / 1300);
  if (closure || token.phoneme.manner === 'plosive') {
    // Open over the final 18 ms of closure ahead of the burst.
    const burst = parts?.[1]?.start ?? end;
    const open = closure ? 0 : clamp(1 + (time - burst) / 0.018);
    return (
      db - (token.voiced ? 5 : 9) * (1 - open) + 5 * open * clamp(hz / 1500)
    );
  }
  if (!token.voiced) {
    db -= 10 * clamp(1 - hz / 1800);
  }
  if (token.base === 'θ') {
    db += 7 * clamp(hz / 2200) * clamp((7000 - hz) / 3000);
  }
  if (token.kind === 'vowel') {
    const f = HILLENBRAND.female[profile];
    if (f) {
      for (let i = 0; i < 2; i++) {
        const centre = f[i];
        db += 3 * Math.exp(-0.5 * ((hz - centre) / 180) ** 2);
      }
    }
    db += token.stress ? 2 : -2;
    db -= 6 * progress ** 4;
  }
  if (token.base === 'j') {
    db -= 6 * (1 - progress);
  }
  return db;
}

export function readArticulated(text, head, envelopes) {
  const draft = readWithResonances(text, head, undefined, {
    correction: 0,
    strength: 0.25,
    phrasing: { base: 211, onset: 5.6, fall: 0.9, accent: 0.54 },
    adjustments: {
      ...sourceSettings,
      jitter: 0.38,
      shimmer: 3,
      breathiness: 0.34,
      glottalChink: 0.8,
      coarticulation: 1.0,
      articulationSpeed: 1.65,
    },
    breathing: true,
  });
  return {
    ...inStudio(
      shapeGesture(draft, envelopes, 0.78, 3, { profiles, adjust }),
      20
    ),
    timeline: utteranceTimeline(draft.plan, {
      words: draft.words,
      language: 'en',
    }),
  };
}
