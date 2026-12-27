/** Project a measured neutral airway onto the existing physical head controls. */
import { tractAreaFunction } from '../../../../src/geometry/dvtd.js';
import { boundaryLoops, meshBounds } from '../../../../src/geometry/slice.js';
import { parseStl } from '../../../../src/geometry/stl.js';
import { tractShape } from '../../../../src/articulation/tract-shape.js';
import { getHeadParameter } from '../../../../src/head-config.js';

export const MAX_AIRWAY_BYTES = 3000084;

// Bound both the grid and the projected triangle work before voxelisation.
// A valid byte count alone cannot exclude a surface in the wrong units.
function checkBounds(mesh) {
  const { min, max } = meshBounds(mesh);
  const size = max.map((x, i) => Math.ceil(x - min[i]) + 5);
  if (
    size.some((x) => !Number.isFinite(x) || x > 255) ||
    size[0] * size[1] * size[2] > 2300000
  ) {
    throw new RangeError('Expected an airway in millimetres');
  }
  const { positions, indices } = mesh;
  let cells = 0;
  for (let i = 0; i < indices.length; i += 3) {
    let area = 1;
    for (const axis of [0, 1]) {
      const a = positions[3 * indices[i] + axis];
      const b = positions[3 * indices[i + 1] + axis];
      const c = positions[3 * indices[i + 2] + axis];
      area *= 1 + Math.ceil(Math.max(a, b, c) - Math.min(a, b, c));
    }
    cells += area;
  }
  const ends = boundaryLoops(mesh);
  if (
    cells > 2000000 ||
    ends.length !== 2 ||
    ends.some((loop) => loop.length > 1500)
  ) {
    throw new RangeError('Expected two open ends and a local triangulation');
  }
}

export function readAirway(bytes) {
  if (
    bytes.length < 134 ||
    bytes.length > MAX_AIRWAY_BYTES ||
    new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(
      80,
      true
    ) *
      50 +
      84 !==
      bytes.length
  ) {
    throw new RangeError('Expected a binary STL with at most 60,000 faces');
  }
  const mesh = parseStl(bytes);
  if (!mesh.positions.every(Number.isFinite)) {
    throw new RangeError('Invalid vertex');
  }
  checkBounds(mesh);
  const { length, areas, distances } = tractAreaFunction(mesh);
  if (
    !(length >= 100 && length <= 220) ||
    areas.length < 30 ||
    areas.some((x) => !(x > 0 && x < 3000))
  ) {
    throw new RangeError('Insufficient connected airway sections');
  }
  return {
    length: length / 10,
    sections: areas.map((area, i) => ({
      at: distances[i] / length,
      area: area / 100,
    })),
  };
}

function compare(scan, head) {
  const { length, areas } = tractShape({}, head);
  const fitted = scan.sections.map(({ at }) => {
    const x = Math.min(1, Math.max(0, at)) * (areas.length - 1);
    const i = Math.floor(x);
    return areas[i] + (x - i) * (areas[Math.ceil(x)] - areas[i]);
  });
  const squared = scan.sections.reduce(
    (sum, { area }, i) => sum + (area - fitted[i]) ** 2,
    0
  );
  return { length, fitted, error: Math.sqrt(squared / fitted.length) };
}

// Holding the other controls fixed, each width scales the affected
// areas linearly. Project the measured differences onto this direction.
// Check the proposal in the actual solver too, since teeth can clip areas.
function proposedWidth(scan, head, key, fitted) {
  const { min, max } = getHeadParameter(key);
  // Stay local so that the probe normally has the same teeth contacts.
  const width = head[key];
  const step = (max - min) * (width <= (min + max) / 2 ? 0.001 : -0.001);
  const probe = compare(scan, { ...head, [key]: width + step }).fitted;
  let product = 0;
  let norm = 0;
  for (let i = 0; i < fitted.length; i++) {
    const delta = probe[i] - fitted[i];
    product += delta * (scan.sections[i].area - fitted[i]);
    norm += delta * delta;
  }
  if (!norm) {
    return head[key];
  }
  return Math.max(min, Math.min(max, width + step * (product / norm)));
}

// Fit time-independent scales. Speech still moves the constrictions.
export function fitAirway(scan, head) {
  const initial = compare(scan, head);
  const { min, max } = getHeadParameter('vocalTractLength');
  // The neutral length is affine in the head control, with an offset
  // from lip thickness. Read both endpoints from the actual solver.
  const neutral = (value) =>
    tractShape({}, { ...head, vocalTractLength: value }).length;
  const shortest = neutral(min);
  const length =
    min + ((max - min) * (scan.length - shortest)) / (neutral(max) - shortest);
  const settings = { vocalTractLength: Math.max(min, Math.min(max, length)) };
  let best = compare(scan, { ...head, ...settings });
  const widths = ['pharynxWidth', 'oralWidth', 'mouthWidth'];
  for (const key of widths) {
    settings[key] = head[key];
  }
  // The oral width also scales the lips. Revisit the three overlapping
  // regions while the fit improves, bounding work on uploaded scans.
  for (let pass = 0; pass < 10; pass++) {
    const previous = best.error;
    for (const key of widths) {
      const current = { ...head, ...settings };
      const value = proposedWidth(scan, current, key, best.fitted);
      const result = compare(scan, { ...current, [key]: value });
      if (result.error < best.error) {
        settings[key] = value;
        best = result;
      }
    }
    if (previous - best.error < 1e-7) {
      break;
    }
  }
  return { ...best, settings, before: initial.error };
}
