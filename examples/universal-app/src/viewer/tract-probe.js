import { tractShape } from '../../../../src/articulation/tract-shape.js';
import {
  VOWEL_CORRECTIONS_2D,
  VOWEL_CORRECTIONS_3D,
} from '../../../../src/articulation/vowel-calibration.js';
import {
  glottalArea,
  steadyFlow,
} from '../../../../src/acoustics/aerodynamics.js';
import { noiseBreathiness } from '../../../../src/acoustics/glottis.js';
import { whisperConstriction } from '../../../../src/acoustics/whisper.js';

// Both the JS and Rust engines sample the plan and then apply this
// solver-specific calibration and section count before each control block.
export function playbackShape(state, head, tier = {}) {
  const { solver, sections = 44 } = tier;
  const vowelCorrections =
    solver === 'fdtd3d'
      ? VOWEL_CORRECTIONS_3D
      : solver === 'fdtd2d'
        ? VOWEL_CORRECTIONS_2D
        : undefined;
  return tractShape(state, head, { sections, vowelCorrections });
}

// The worker returns acoustic RMS pressure, which cannot tell us the
// direction of mean flow. Estimate it separately with the same two-orifice
// model in steady state. This omits compliance and vocal fold oscillation.
export function estimateFlow(shape, state, head) {
  const { glottis, frication, velumArea } = shape;
  const opening = glottalArea(
    glottis,
    noiseBreathiness(head.breathiness, glottis.breath),
    head.glottalChink,
    head
  );
  const outlet =
    glottis.whisper > 0
      ? whisperConstriction(shape)
      : frication.area + velumArea;
  const pressure = Math.max(0, state.lungPressure ?? head.lungPressure);
  const { flow } = steadyFlow(10 * pressure, opening, outlet);
  // Parallel orifices with the same pressure drop divide the flow by area.
  const nasal = outlet > 0 ? flow * (velumArea / outlet) : 0;
  return { flow, oral: flow - nasal, nasal };
}

export function sectionAt(shape, fraction) {
  const count = shape.areas.length;
  const index = Math.min(count - 1, Math.max(0, Math.floor(fraction * count)));
  return {
    index,
    distance: ((index + 0.5) / count) * shape.length,
    area: shape.areas[index],
  };
}

// Average opposite vertices so off-centre tract sections (tongue
// constrictions) use the actual lumen centre, not the neutral path.
export function ringCentre(mesh, section) {
  const { ring, positions } = mesh;
  const start = section * ring * 3;
  const opposite = start + (ring * 3) / 2;
  return [0, 1, 2].map(
    (axis) => (positions[start + axis] + positions[opposite + axis]) / 2
  );
}
