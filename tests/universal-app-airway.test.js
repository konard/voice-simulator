/** A local scan should inform the solver without replacing the rest of the voice. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'test-anywhere';
import { DEFAULT_HEAD, synthesize } from '../src/index.js';
import {
  fitAirway,
  readAirway,
} from '../examples/universal-app/src/viewer/airway.js';

const file = new globalThis.URL(
  './fixtures/dvtd/s2-22-ehe-schwa-inner-surface.stl.gz',
  import.meta.url
);
const stl = () => gunzipSync(readFileSync(file));

describe('airway from a local STL', () => {
  it('fits an open MRI tract and changes the simulation at a fixed seed', () => {
    const scan = readAirway(stl());
    const head = { ...DEFAULT_HEAD, pitch: 195, surfaceMoisture: 0.81 };
    const { settings, error, before } = fitAirway(scan, head);
    expect(scan.length > 11 && scan.length < 20).toBe(true);
    expect(scan.sections.length > 30).toBe(true);
    expect(error < before).toBe(true);
    expect(Object.keys(settings).sort()).toEqual([
      'mouthWidth',
      'oralWidth',
      'pharynxWidth',
      'vocalTractLength',
    ]);
    const render = (values) =>
      synthesize('ə', { head: values, ipa: true, tier: 'telephone', seed: 1 })
        .samples;
    const initial = render(head);
    const changed = render({ ...head, ...settings });
    expect(changed.some((x, i) => Math.abs(x - initial[i]) > 0.001)).toBe(true);
  });
  it('rejects missing triangles, invalid vertices and extreme scale before voxel allocation', () => {
    expect(() => readAirway(new Uint8Array(84))).toThrow();
    const bytes = stl();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (const x of [Infinity, NaN, 1e8]) {
      view.setFloat32(96, x, true);
      expect(() => readAirway(bytes)).toThrow();
    }
  });
});
