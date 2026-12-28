// Compare the opening quadrature for one head without allocating finer FDTD grids.
import { performance } from 'node:perf_hooks';
import { buildVoxelModel, CELL_TRACT } from '../src/acoustics/voxel-model.js';
import { presetHeadConfig } from '../src/head-config.js';
const head = presetHeadConfig('female');
for (const dx of [0.5, 0.4]) {
  for (const openingDetail of [1, 5, 10]) {
    const start = performance.now();
    const { opening, cells, links } = buildVoxelModel(head, {
      dx,
      openingDetail,
    });
    const volume =
      opening.bins.reduce((sum, bin) => sum + bin.heads.at(-1), 0) *
      opening.sample *
      opening.binLength;
    console.log(
      JSON.stringify({
        dx,
        openingDetail,
        cells: cells.length,
        links: links.a.length,
        tract: cells.filter((c) => c.kind === CELL_TRACT).length,
        points: opening.samplesPerCell,
        volume,
        entries: opening.bins.reduce((sum, b) => sum + b.weights.length, 0),
        ms: performance.now() - start,
      })
    );
  }
}
