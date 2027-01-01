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

// Keep the upper resonances of the voiced dental for /θ/. Attenuate the
// voicing peak and let the waveguide supply turbulence at the teeth.
function narrativeAdjust(phone, time, band) {
  const hz = 125 * band;
  if (phone.token.base === 'θ') {
    return 8 * clamp((hz - 2200) / 2000) - 30 * clamp((1100 - hz) / 600);
  }
  let db = adjust(phone, time, band);
  if (phone.token.base === 'ð') {
    return db - 3 + 6 * clamp((hz - 2300) / 2500);
  }
  if (phone.token.kind === 'vowel') {
    const f = HILLENBRAND.female[phone.profile];
    if (f) {
      for (let i = 0; i < 2; i++) {
        db += 3 * Math.exp(-0.5 * ((hz - f[i]) / 140) ** 2);
      }
    }
    if (!phone.token.stress) {
      db -= 2;
    }
  }
  // Retain more of the fundamental relative to the next two harmonics.
  if (phone.token.voiced) {
    db +=
      4 * clamp((450 - hz) / 160) -
      1.2 * clamp((hz - 280) / 220) * clamp((970 - hz) / 250);
  }
  return db;
}

const articulated = {
  strength: 0.25,
  phrasing: { base: 211, onset: 5.6, fall: 0.9, accent: 0.54 },
  adjustments: {
    ...sourceSettings,
    jitter: 0.38,
    shimmer: 3,
    breathiness: 0.34,
    glottalChink: 0.8,
    coarticulation: 1,
    articulationSpeed: 1.65,
  },
};
const narrated = {
  strength: 0.12,
  blockSize: 8,
  narration: true,
  adjustments: {
    ...sourceSettings,
    tenseness: 0.68,
    breathiness: 0.265,
    jitter: 0.38,
    shimmer: 2.5,
    glottalChink: 0.78,
    larynxPitch: 0.42,
    pauseLength: 1.46,
    speechRate: 1.09,
    coarticulation: 1.2,
    articulationSpeed: 1.23,
    finalCreak: 0.14,
  },
};

export function readArticulated(
  text,
  head,
  envelopes,
  { narration = false, physics } = {}
) {
  const draft = readWithResonances(text, head, undefined, {
    correction: 0,
    physics,
    breathing: true,
    ...(narration ? narrated : articulated),
  });
  const audio = narration
    ? shapeGesture(draft, envelopes, 0.8, 4.5, {
        smooth: true,
        profiles: (phone) =>
          phone.token.base === 'θ'
            ? [{ ...phone, profile: 'ð' }]
            : profiles(phone),
        adjust: narrativeAdjust,
      })
    : shapeGesture(draft, envelopes, 0.78, 3, { profiles, adjust });
  return {
    ...inStudio(audio, 20),
    plan: draft.plan,
    ipa: draft.ipa,
    timeline: utteranceTimeline(draft.plan, {
      words: draft.words,
      language: 'en',
    }),
  };
}
