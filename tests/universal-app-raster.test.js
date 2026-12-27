import { describe, it, expect } from 'test-anywhere';
import { triangle } from '../examples/universal-app/src/viewer/cpu-raster.js';
import { hardwareContext } from '../examples/universal-app/src/viewer/graphics-context.js';
import { prepareMeshes } from '../examples/universal-app/src/viewer/prepare-meshes.js';

function tile() {
  const vertices = new Float32Array([
    0, 0, 0, 1, 0, 1, 1, 0, 4, 0, 1, 0, 0, 1, 4, 0, 0, 1, 1, 1, 1,
  ]);
  return {
    vertices,
    width: 4,
    height: 4,
    depth: new Float32Array(16).fill(Infinity),
    data: new Uint8ClampedArray(64),
  };
}
const surface = () => ({ opacity: 1, side: 1, pixel: [20, 30, 40] });
const pixel = (frame, index = 0) =>
  Array.from(frame.data.subarray(4 * index, 4 * index + 4));

describe('CPU preview', () => {
  it('preserves nearer surfaces, winding and depth order', () => {
    const frame = tile();
    triangle(frame, surface(), 0, 2, 1);
    expect(pixel(frame)).toEqual([0, 0, 0, 0]);
    triangle(frame, surface(), 0, 1, 2);
    expect(pixel(frame)).toEqual([20, 30, 40, 255]);
    expect(pixel(frame, 15)).toEqual([0, 0, 0, 0]);
    for (const z of [0.5, -0.5]) {
      for (const i of [2, 9, 16]) {
        frame.vertices[i] = z;
      }
      triangle(frame, { ...surface(), pixel: [100, 40, 0] }, 0, 1, 2);
      expect(pixel(frame)[0]).toBe(z > 0 ? 20 : 100);
    }
  });
  it('maps portrait UVs and clips a partial triangle through the airway plane', () => {
    const frame = tile();
    const texture = {
      width: 2,
      height: 1,
      data: [255, 0, 0, 255, 0, 255, 0, 255],
    };
    triangle(frame, { ...surface(), texture }, 0, 1, 2);
    expect(pixel(frame)).toEqual([255, 0, 0, 255]);
    expect(pixel(frame, 2)).toEqual([0, 255, 0, 255]);
    frame.depth.fill(Infinity);
    frame.vertices[20] = -1;
    triangle(frame, surface(), 0, 1, 2);
    expect(pixel(frame)).toEqual([20, 30, 40, 255]);
    expect(pixel(frame, 2)).toEqual([0, 255, 0, 255]);
  });
});

it('uses the canvas preview when a browser returns software WebGL2', () => {
  let name = 'ANGLE (SwiftShader Device)';
  let released = 0;
  const gl = {
    getExtension: (key) =>
      key === 'WEBGL_lose_context'
        ? {
            loseContext() {
              released++;
            },
          }
        : name && { UNMASKED_RENDERER_WEBGL: 1 },
    getParameter: () => name,
  };
  const canvas = {
    getContext(type, options) {
      expect(type).toBe('webgl2');
      expect(options.failIfMajorPerformanceCaveat).toBe(true);
      return gl;
    },
  };
  expect(hardwareContext(canvas)).toBe(null);
  name = 'llvmpipe';
  expect(hardwareContext(canvas)).toBe(null);
  name = 'Accelerated';
  expect(hardwareContext(canvas)).toBe(gl);
  name = null;
  expect(hardwareContext(canvas)).toBe(gl);
  expect(released).toBe(2);
  expect(hardwareContext({ getContext: () => null })).toBe(null);
});

it('installs the first head immediately and cancels superseded preview builds', async () => {
  const installed = [];
  function* parts(name) {
    yield;
    yield;
    return name;
  }
  const apply = (value) => installed.push(value);
  prepareMeshes(parts('initial'), apply, true);
  const cancel = prepareMeshes(parts('discard'), apply);
  cancel();
  expect(installed).toEqual(['initial']);
  await new Promise((resolve) => {
    prepareMeshes(parts('current'), (value) => {
      apply(value);
      resolve();
    });
  });
  expect(installed).toEqual(['initial', 'current']);
});
