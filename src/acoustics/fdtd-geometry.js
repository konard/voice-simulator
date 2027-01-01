import { CELL_AIR, OPEN_FACE_NORMALS } from './voxel-model.js';

/** Kind of the links that carry the spherical-wave boundary flow. */
const LINK_RADIATION = 4;

export function resample(values, position) {
  const source = Math.max(
    0,
    Math.min(values.length - 1, position * values.length - 0.5)
  );
  const lower = Math.floor(source);
  const upper = Math.min(values.length - 1, lower + 1);
  return values[lower] + (values[upper] - values[lower]) * (source - lower);
}

/** Cell indices of every tube (tract, nose, pouches) sorted by arc. */
function tubeMembers(cells) {
  const tubes = [];
  cells.forEach((cell, index) => {
    if (cell.kind !== CELL_AIR) {
      const tube = cell.tube ?? cell.kind;
      (tubes[tube] ??= []).push(index);
    }
  });
  return tubes
    .filter(Boolean)
    .map((members) => members.sort((a, b) => cells[a].arc - cells[b].arc));
}

/**
 * Calls visit(index, other, weight) for every pair of cells of a tube
 * within 2 dx of arc, weighted by a triangular kernel of half-width 2 dx.
 */
function forNeighbours(cells, sorted, dx, visit) {
  const reach = 2 * dx;
  let low = 0;
  for (const index of sorted) {
    const arc = cells[index].arc;
    while (cells[sorted[low]].arc < arc - reach) {
      low++;
    }
    for (let position = low; position < sorted.length; position++) {
      const other = sorted[position];
      if (cells[other].arc > arc + reach) {
        break;
      }
      visit(index, other, 1 - Math.abs(cells[other].arc - arc) / reach);
    }
  }
}

/**
 * Cross-section of the envelope at each tube cell. Cells of a tube form
 * slices about `dx` apart in arc length; a triangular kernel of half-width
 * 2 dx sums to exactly one slice per dx, so the weighted count times dx²
 * is the voxelised cross-section.
 */
export function envelopeAreas(model) {
  const { cells, dx } = model;
  const areas = new Float64Array(cells.length).fill(dx * dx);
  for (const sorted of tubeMembers(cells)) {
    for (const index of sorted) {
      areas[index] = 0;
    }
    forNeighbours(cells, sorted, dx, (index, other, weight) => {
      areas[index] += (weight * dx * dx) / 2;
    });
  }
  return areas;
}

/**
 * Open faces of the free-air shell absorb a plane wave (admittance 1). A
 * spherical wave leaving a small shell also carries the reactive flow
 * (c / r) * integral(p dt) (first-order Bayliss-Turkel condition); without
 * it the shell reflects the low frequencies and the pressure falls off
 * slower than 1/r. Each boundary cell gets a link to a ghost cell held at
 * zero pressure: the link velocity integrates the cell pressure, so with
 * conductance faces * dx / r it carries that flow.
 */
export function withSphericalBoundary(model) {
  const { cells, links, openFaces, dx } = model;
  const { lips, nostrils } = model.landmarks;
  const boundary = [];
  const conductance = [];
  const admittance = Float64Array.from(openFaces);
  cells.forEach((cell, index) => {
    if (cell.kind !== CELL_AIR || openFaces[index] === 0) {
      return;
    }
    const offsets = [lips, nostrils].map((centre) =>
      cell.point.map((value, axis) => value - centre[axis])
    );
    const distances = offsets.map((offset) => Math.hypot(...offset));
    const nearest = distances[0] <= distances[1] ? 0 : 1;
    const radius = Math.max(dx, distances[nearest]);
    // A face passes the share of an outgoing wave that crosses it.
    let weight = 0;
    OPEN_FACE_NORMALS.forEach((normal, bit) => {
      if (model.openMasks[index] & (1 << bit)) {
        const cosine =
          (normal[0] * offsets[nearest][0] +
            normal[1] * offsets[nearest][1] +
            normal[2] * offsets[nearest][2]) /
          radius;
        weight += Math.max(0, cosine);
      }
    });
    admittance[index] = weight;
    boundary.push(index);
    conductance.push((weight * dx) / (radius + dx / 2));
  });
  const first = links.a.length;
  const ghost = cells.length;
  const count = first + boundary.length;
  const a = new Int32Array(count);
  a.set(links.a);
  a.set(boundary, first);
  const b = new Int32Array(count).fill(ghost);
  b.set(links.b);
  const kind = new Uint8Array(count).fill(LINK_RADIATION);
  kind.set(links.kind);
  return {
    model: {
      ...model,
      cells: [...cells, { kind: CELL_AIR, arc: 0, point: [0, 0, 0] }],
      links: { ...links, a, b, kind },
      openFaces: [...admittance, 0],
    },
    first,
    ghost,
    conductance,
  };
}

/** Index of the free-air cell closest to a point. */
export function nearestAirCell(cells, point) {
  let best = -1;
  let bestDistance = Infinity;
  cells.forEach((cell, index) => {
    if (cell.kind !== CELL_AIR) {
      return;
    }
    const distance = Math.hypot(
      ...cell.point.map((value, axis) => value - point[axis])
    );
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}
