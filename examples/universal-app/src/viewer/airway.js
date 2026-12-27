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
  const fitted = scan.sections.map(
    ({ at }) => areas[Math.round(at * (areas.length - 1))]
  );
  const squared = scan.sections.reduce(
    (sum, { area }, i) => sum + (area - fitted[i]) ** 2,
    0
  );
  return { length, fitted, error: Math.sqrt(squared / fitted.length) };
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
  for (const key of ['pharynxWidth', 'oralWidth', 'mouthWidth']) {
    const range = getHeadParameter(key);
    settings[key] = head[key];
    for (let i = 0; i <= 32; i++) {
      const value = range.min + ((range.max - range.min) * i) / 32;
      const result = compare(scan, { ...head, ...settings, [key]: value });
      if (result.error < best.error) {
        settings[key] = value;
        best = result;
      }
    }
  }
  return { ...best, settings, before: initial.error };
}
