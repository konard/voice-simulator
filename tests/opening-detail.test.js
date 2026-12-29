import { describe, expect, it } from 'test-anywhere';
import { buildVoxelModel } from '../src/acoustics/voxel-model.js';
import { presetHeadConfig } from '../src/head-config.js';
import { rendererModel } from '../src/engine/rust-renderer.js';
import {
  referenceCells,
  weightErrors,
} from '../experiments/issue-230-precision.mjs';
import { prepareUtterance } from '../src/synthesize.js';

function integratedVolume({ opening }) {
  const { bins, binLength, sample } = opening;
  return (
    bins.reduce((sum, bin) => sum + bin.heads.at(-1), 0) * sample * binLength
  );
}

describe('3D opening integration', () => {
  it('converges at the tract ends without adding pressure states', () => {
    const head = presetHeadConfig('female');
    const { renderOptions } = prepareUtterance('a', {
      head,
      ipa: true,
      tier: 'studio',
      openingDetail: 10,
    });
    const coarse = buildVoxelModel(head, { dx: 0.5, openingDetail: 1 });
    const studio = buildVoxelModel(head, { dx: 0.5 });
    const fine = rendererModel(head, renderOptions);
    expect(studio.opening.samplesPerCell).toBe(125 * coarse.opening.per);
    expect(fine.opening.samplesPerCell).toBe(1000 * coarse.opening.per);
    expect(fine.cells.length).toBe(coarse.cells.length);
    expect(fine.links.a.length).toBe(coarse.links.a.length);
    expect(fine.opening.cellWeights.length).toBe(
      coarse.opening.cellWeights.length
    );
    // Compare the mean incisor pull with independent integration across
    // each whole voxel, including those that straddle an edge of the gap.
    const cells = referenceCells(coarse);
    const before = weightErrors(coarse, cells);
    const after = weightErrors(studio, cells);
    const best = weightErrors(fine, cells);
    expect(before.cells).toBeGreaterThan(0);
    expect(after.mae).toBeLessThan(before.mae / 1000);
    expect(best.mae).toBeLessThan(after.mae / 10);
    expect(best.referenceChange).toBeLessThan(best.mae / 100);
    const reference = integratedVolume(fine);
    expect(Math.abs(integratedVolume(coarse) - reference)).toBeGreaterThan(0.1);
    expect(Math.abs(integratedVolume(studio) - reference)).toBeLessThan(0.01);
    expect(
      studio.opening.cellWeights.some(
        (w, i) => Math.abs(w - coarse.opening.cellWeights[i]) > 0.01
      )
    ).toBe(true);
  });
  it('rejects unbounded subdivision counts', () => {
    expect(() => buildVoxelModel({}, { openingDetail: 100 })).toThrow(
      /openingDetail/
    );
  });
});
