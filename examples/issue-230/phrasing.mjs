// Restart the speaker's pitch envelope at each intonation phrase. The
// original plan still supplies stress and punctuation.
import { intonationPhrases } from '../../src/articulation/prosody.js';

// Share the same time basis with the least-squares fit. The Gaussian rise
// spans 26% of a phrase, capped at 480 ms to avoid stretching one accent
// across multiple words. Use semitones for the additive terms.
export function visitPitch(plan, visit) {
  const {
    frameRate,
    channels: { f0 },
    head,
  } = plan;
  const phrases = intonationPhrases(plan.segments);
  let first = 0;
  for (const [i, { nuclei }] of phrases.entries()) {
    const start = nuclei[0].start;
    const end = nuclei.at(-1).end;
    const next = phrases[i + 1]?.nuclei[0].start;
    const last =
      next === undefined
        ? f0.length
        : Math.round((frameRate * (end + next)) / 2);
    const span = Math.max(end - start, 0.2);
    const width = Math.min(0.48, span * 0.26);
    for (let j = first; j < last; j++) {
      const seconds = Math.max(0, j / frameRate - start);
      const progress = Math.min(1, seconds / span);
      const rise = Math.exp(-0.5 * (seconds / width) ** 2);
      const tune = 12 * Math.log2(f0[j] / head.pitch);
      visit(j, rise, progress, tune);
    }
    first = last;
  }
}

export function phrasePitch(plan, { onset, fall, accent, base = 198 }) {
  const {
    channels: { f0, larynxHeight },
    head,
  } = plan;
  visitPitch(plan, (j, rise, progress, tune) => {
    const offset = onset * rise - fall * progress + accent * tune;
    const target = base * 2 ** (offset / 12);
    larynxHeight[j] += (head.larynxPitch ?? 0) * Math.log2(target / f0[j]);
    f0[j] = target;
  });
}

// Reproduce these constants with experiments/issue-230-fit-phrasing.mjs.
export const readerPhrase = {
  base: 207,
  onset: 3.47,
  fall: 0.51,
  accent: 0.33,
};
