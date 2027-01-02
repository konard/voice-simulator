import { suffixKey } from '../parameters/articulation.js';

/** Lead of the lips before a rounded sound, seconds (range 0.05 to 0.25). */
export const ROUNDING_LEAD = 0.12;
/** Lead of the velum before a nasal sound, seconds (range 0.03 to 0.15). */
export const VELUM_LEAD = 0.08;
/**
 * Lead of a second-order system with time constant `timeConstant`: the time
 * it needs to cover half of a step, which keeps the middle of a transition
 * at the boundary between two sounds.
 */
const HALF_STEP = 1.68;
/** Limits of the time constants for the fit (seconds). */
const TIME_CONSTANT_MIN = 0.005;
const TIME_CONSTANT_MAX = 0.08;

function articulator(timeConstant, lead, leadRange) {
  const anticipated = lead ?? HALF_STEP * timeConstant;
  const [leadMin, leadMax] = leadRange ?? [anticipated / 2, anticipated * 2];
  return Object.freeze({
    timeConstant,
    lead: anticipated,
    min: TIME_CONSTANT_MIN,
    max: TIME_CONSTANT_MAX,
    leadMin,
    leadMax,
  });
}

/**
 * Articulation channels: time constant of each of the `DYNAMICS_ORDER`
 * one-pole filters and lead in seconds; `min` and `max` bound the time
 * constant and `leadMin` and `leadMax` the lead in
 * experiments/issue-11-fit-dynamics.mjs. `head.articulationSpeed` divides
 * both, `head.coarticulation` multiplies the lead.
 */
export const ARTICULATORS = Object.freeze({
  height: articulator(0.03),
  backness: articulator(0.03),
  rounding: articulator(0.02, ROUNDING_LEAD, [0.05, 0.25]),
  rhotic: articulator(0.025),
  palatalization: articulator(0.02),
  lipAmount: articulator(0.01),
  lipArea: articulator(0.006),
  tongueAmount: articulator(0.012),
  tongueArea: articulator(0.006),
  tongueLocation: articulator(0.012),
  tongueWidth: articulator(0.012),
  velum: articulator(0.022, VELUM_LEAD, [0.03, 0.15]),
  voicing: articulator(0.008),
  aspiration: articulator(0.01),
  glottalClosure: articulator(0.006),
  frication: articulator(0.006),
  sibilance: articulator(0.01),
  trill: articulator(0.01),
  lateral: articulator(0.015),
  // Free articulators (issue 40): the planner sets them from the other
  // channels; voices and emotions move them apart (tract-shape.js). The
  // jaw lags the tongue tip, but reaches the sibilant gap within the 66 ms
  // of a stressed [z] (experiments/issue-40-sibilant-jaw.txt).
  jaw: articulator(0.02),
  lipProtrusion: articulator(0.02, ROUNDING_LEAD, [0.05, 0.25]),
  larynxHeight: articulator(0.04),
  tongueRoot: articulator(0.03),
});

// The exact integrator has no implicit advance from frame averaging.
// See docs/case-studies/issue-232/motion.md for the closure calibration.
function continuousLead(name, lead) {
  if (name === 'lipAmount') {
    return 0.019;
  }
  return name.startsWith('tongue') && name !== 'tongueRoot'
    ? lead + 0.001
    : lead;
}

/** Head keys of the leads of the channels that have one in the head. */
const HEAD_LEADS = Object.freeze({
  rounding: 'roundingLead',
  lipProtrusion: 'roundingLead',
  velum: 'velumLead',
});

/** Head key of the speed of each channel: speedJaw. */
const SPEED_KEYS = Object.freeze(
  Object.fromEntries(
    Object.keys(ARTICULATORS).map((name) => [name, suffixKey('speed', name)])
  )
);

/**
 * Time constant and lead of an articulator, with the overrides: the
 * head's articulationSpeed and speed<Channel> divide both,
 * coarticulation multiplies the lead, and roundingLead and velumLead set
 * the leads of rounding, lipProtrusion and velum.
 */
export function articulatorFor(name, head, override, classic) {
  const defaults = ARTICULATORS[name];
  const lead = head[HEAD_LEADS[name]];
  const entry = {
    timeConstant: defaults.timeConstant,
    lead:
      lead ?? (classic ? defaults.lead : continuousLead(name, defaults.lead)),
    ...override,
  };
  const speed = head.articulationSpeed * (head[SPEED_KEYS[name]] ?? 1);
  return {
    timeConstant: entry.timeConstant / speed,
    lead: (entry.lead * head.coarticulation) / speed,
  };
}
