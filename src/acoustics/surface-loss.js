/**
 * Rest geometry of the oral lining. Losses here scale the existing
 * boundary layer, leaving the glottis, constrictions, nasal passages and
 * free space alone. See docs/SURFACE-LOSSES.md for assumptions and units.
 */
import { incisorDepth } from '../articulation/teeth.js';
import { DEFAULT_HEAD } from '../head-config.js';

function geometry(head) {
  const {
    vocalTractLength: length = DEFAULT_HEAD.vocalTractLength,
    pharynxRatio = DEFAULT_HEAD.pharynxRatio,
    lipThickness = DEFAULT_HEAD.lipThickness,
    incisorThickness = DEFAULT_HEAD.incisorThickness,
  } = head;
  return {
    length,
    bend: length * pharynxRatio,
    front: length - incisorDepth({ lipThickness }),
    incisorThickness,
  };
}

export function materials(head = {}, teeth, shape = head) {
  const {
    surfaceMoisture = 0.5,
    tongueLoss = 1,
    palateLoss = 1,
    lipLoss = 1,
    toothLoss = 1,
  } = head;
  const enamel = teeth ? toothLoss : 1;
  if (
    surfaceMoisture === 0.5 &&
    tongueLoss === 1 &&
    palateLoss === 1 &&
    lipLoss === 1 &&
    enamel === 1
  ) {
    return null;
  }
  // Parallel patches add admittances. The phenomenological wet patch
  // has twice the loss of a dry patch. Normalise at 50% coverage.
  const film = (1 + surfaceMoisture) / 1.5;
  const { length, bend, front, incisorThickness } = geometry(shape);
  return {
    length,
    bend,
    front,
    back: teeth ? front - incisorThickness : front,
    tongue: film * tongueLoss,
    palate: film * palateLoss,
    lips: film * lipLoss,
    enamel: film * enamel,
  };
}

export function fraction(value) {
  return Math.min(1, Math.max(0, value));
}

/**
 * Fractional section lengths, so a row of teeth narrower than one
 * section still counts on a coarse grid. The sheet and waveguide cannot
 * resolve vertical position, so they average the two sides of the lumen.
 */
export function sectionLosses(head, count, teeth = true) {
  const m = materials(head, teeth);
  if (!m) {
    return null;
  }
  const step = m.length / count;
  const oral = (m.tongue + m.palate) / 2;
  const profile = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const bend = fraction(m.bend / step - i);
    const back = fraction(m.back / step - i);
    const front = fraction(m.front / step - i);
    profile[i] =
      bend +
      (back - bend) * oral +
      (front - back) * m.enamel +
      (1 - front) * m.lips;
  }
  return profile;
}
