import {
  noseShape,
  tractShape,
} from '../../../../src/articulation/tract-shape.js';
import {
  VOWEL_CORRECTIONS_2D,
  VOWEL_CORRECTIONS_3D,
} from '../../../../src/articulation/vowel-calibration.js';
import {
  glottalArea,
  steadyFlow,
} from '../../../../src/acoustics/aerodynamics.js';
import { noiseBreathiness } from '../../../../src/acoustics/glottis.js';
import {
  whisperConstriction,
  WHISPER_CLOSED_AREA,
} from '../../../../src/acoustics/whisper.js';

import {
  arcPoint,
  tractCenterline,
} from '../../../../src/geometry/centerline.js';
import { VOWEL_LENGTH_SCALE_3D } from '../../../../src/articulation/vowel-space.js';
import { GLOTTIS_HYSTERESIS } from '../../../../src/acoustics/fdtd3d.js';
import { LARYNX_TRAVEL } from '../../../../src/acoustics/voxel-model.js';
import { noseSections } from '../../../../src/acoustics/voice.js';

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

// The 3D calibration length is a control input. Fdtd3d moves its source
// plane along the fixed voxel path, in whole cells. Reconstruct this at
// display cadence. A missed control block near a threshold can change the
// hysteresis decision by one cell, so label this length as approximate.
export function voxelPath(head, shape, tier, previousRise) {
  const { dx = 0.8 } = tier;
  const rest = head.vocalTractLength;
  const target = (rest - shape.length / VOWEL_LENGTH_SCALE_3D) / dx;
  const travel = Math.floor((LARYNX_TRAVEL * rest) / dx + 1e-9);
  const rise =
    previousRise !== undefined &&
    Math.abs(target - previousRise) <= 0.5 + GLOTTIS_HYSTERESIS
      ? previousRise
      : Math.max(-travel, Math.min(travel, Math.round(target)));
  const start = rise * dx;
  const length = rest - start;
  const count = shape.areas.length;
  const { layout } = tractCenterline(head, { sections: 1 });
  const points = new Float64Array(3 * count);
  const tangents = new Float64Array(3 * count);
  for (let i = 0; i < count; i++) {
    const { point, tangent } = arcPoint(
      start + ((i + 0.5) * length) / count,
      layout
    );
    points.set(point, 3 * i);
    tangents.set(tangent, 3 * i);
  }
  return { points, tangents, count, length, rise };
}

// The waveguide resamples its nasal branch and replaces the first section
// with the port. In FDTD the port consists of separate inter-tube links.
export function playbackNose(head, tier = {}, velumArea = 0) {
  if (tier.solver !== 'waveguide') {
    return noseShape(head);
  }
  const count = noseSections(head, tier.sections ?? 44);
  const nose = noseShape(head, count);
  nose.areas[0] = Math.max(1e-4, velumArea);
  return nose;
}

// VoiceRenderer updates the posture of whispered fricatives and stops
// before estimating the glottal opening. Leave the plan sample untouched.
export function lfGeometry(shape, head) {
  const { glottis, frication, velumArea } = shape;
  const whispered = glottis.whisper > 0;
  const constriction = whispered
    ? whisperConstriction(shape)
    : frication.area + velumArea;
  const control = whispered
    ? {
        ...glottis,
        stopClosure: Math.min(
          1,
          Math.max(0, 1 - constriction / WHISPER_CLOSED_AREA)
        ),
        fricative: Math.min(1, Math.max(0, frication.gain)),
      }
    : glottis;
  const mean = glottalArea(
    control,
    noiseBreathiness(head.breathiness, glottis.breath),
    head.glottalChink,
    head
  );
  return { mean, constriction };
}

// The worker returns acoustic RMS pressure, which cannot tell us the
// direction of mean flow. Estimate it separately with the same two-orifice
// model in steady state. This omits compliance and vocal fold oscillation.
export function estimateFlow(shape, state, head) {
  const { velumArea } = shape;
  const { mean: opening, constriction: outlet } = lfGeometry(shape, head);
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
