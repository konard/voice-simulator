// Independent quadrature for the mean weight of every cell affected by the
// incisors. Split the integral where the pull changes formula. At fixed z
// the Gaussian separates into two one-dimensional integrals in x and y.
import {
  buildVoxelModel,
  CELL_TRACT,
  TEETH_APPROACH,
} from '../src/acoustics/voxel-model.js';
import { presetHeadConfig } from '../src/head-config.js';
import { loadVoice } from '../src/voice-file.js';
import { readFileSync } from 'node:fs';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';

// Positive nodes and weights for the eight-point Gauss-Legendre rule.
const rule = [
  [0.1834346424956498, 0.362683783378362],
  [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745],
  [0.9602898564975363, 0.1012285362903763],
];
function integrate(fn, centre, dx, knots, parts) {
  const a = centre - dx / 2,
    b = centre + dx / 2;
  let start = a,
    sum = 0;
  for (const end of [...knots.filter((x) => x > a && x < b), b]) {
    const half = (end - start) / (2 * parts);
    for (let i = 0; i < parts; i++) {
      const mid = start + half * (2 * i + 1);
      for (const [node, w] of rule) {
        sum += w * half * (fn(mid - node * half) + fn(mid + node * half));
      }
    }
    start = end;
  }
  return sum / dx;
}

function reference(
  [x, y, z],
  dx,
  { edge, width, restGap, plane, reach },
  parts
) {
  const outer = reach + TEETH_APPROACH;
  return integrate(
    (at) => {
      const taper = Math.min(
        1,
        Math.max(0, (outer - Math.abs(at - plane)) / TEETH_APPROACH)
      );
      // The model softens the squared distance in (0.5 cm)^2 units at 0.15.
      const coefficient = -taper / (0.5 ** 2 * 0.15);
      function axis(centre, low, high) {
        return integrate(
          (point) =>
            Math.exp(coefficient * Math.max(0, low - point, point - high) ** 2),
          centre,
          dx,
          [low, high],
          parts
        );
      }
      return axis(x, -width / 2, width / 2) * axis(y, edge - restGap, edge);
    },
    z,
    dx,
    [plane - outer, plane - reach, plane + reach, plane + outer],
    parts
  );
}

export function referenceCells({ cells, teeth, dx }) {
  return cells.flatMap(({ kind, point }, i) => {
    if (
      kind !== CELL_TRACT ||
      Math.abs(point[2] - teeth.plane) > teeth.reach + TEETH_APPROACH + dx / 2
    ) {
      return [];
    }
    const target = reference(point, dx, teeth, 8);
    const check = reference(point, dx, teeth, 4);
    return [{ i, target, check }];
  });
}

export function weightErrors({ opening }, targets) {
  let error = 0,
    squared = 0,
    referenceChange = 0;
  for (const { i, target, check } of targets) {
    let mean = 0;
    for (let j = 0; j < opening.per; j++) {
      mean += opening.cellWeights[i * opening.per + j] / opening.per;
    }
    error += Math.abs(mean - target);
    squared += (mean - target) ** 2;
    referenceChange += Math.abs(check - target);
  }
  return {
    cells: targets.length,
    mae: error / targets.length,
    rms: Math.sqrt(squared / targets.length),
    referenceChange: referenceChange / targets.length,
  };
}

function compare(name, head, dx) {
  let baseline, targets;
  for (const openingDetail of [1, 5, 10]) {
    const model = buildVoxelModel(head, { dx, openingDetail });
    targets ??= referenceCells(model);
    const errors = weightErrors(model, targets);
    baseline ??= errors.mae;
    console.log(
      JSON.stringify({
        name,
        dx,
        openingDetail,
        ...errors,
        factor: baseline / errors.mae,
      })
    );
  }
}

if (argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, head] of [
    ['female', presetHeadConfig('female')],
    [
      'reader',
      loadVoice(readFileSync('examples/issue-230/reader.json', 'utf8')).head,
    ],
  ]) {
    for (const dx of [0.5, 0.4]) {
      compare(name, head, dx);
    }
  }
}
