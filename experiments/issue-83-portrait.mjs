/** Local CPU preview check, after installing the universal-app dependencies. */

import assert from 'node:assert/strict';

import { DEFAULT_HEAD } from '../src/index.js';
import { demoFace } from '../examples/universal-app/src/viewer/demo-face.js';
import { shapeFace } from '../examples/universal-app/src/viewer/face-surface.js';
import { CanvasRenderer } from '../examples/universal-app/src/viewer/renderer.js';

const { PerspectiveCamera, Scene } =
  await import('../examples/universal-app/node_modules/three/build/three.module.js');
const ctx = {
  createImageData: (width, height) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }),
  putImageData() {},
};
const renderer = new CanvasRenderer({ getContext: () => ctx });
renderer.setSize(360, 360);
const scene = new Scene();
const model = demoFace();
shapeFace(model, DEFAULT_HEAD);
scene.add(model);
const camera = new PerspectiveCamera(30, 1, 0.1, 500);
camera.position.set(12, 0, 60);
camera.lookAt(0, -2, 0);
renderer.render(scene, camera);
const first = renderer.frame.data.slice();
const visible = renderer.frame.depth.filter(Number.isFinite).length;
assert.ok(visible > 15000);
for (const mesh of model.children) {
  const index = mesh.morphTargetDictionary?.jawOpen;
  if (index !== undefined) {
    mesh.morphTargetInfluences[index] = 0.5;
  }
}
renderer.render(scene, camera);
const moved = renderer.frame.data.filter(
  (v, i) => i % 4 === 0 && Math.abs(first[i] - v) > 8
).length;
assert.ok(moved > 200);
shapeFace(model, { ...DEFAULT_HEAD, headWidth: 1.17, noseLength: 1.35 });
renderer.render(scene, camera);
const edited = renderer.frame.depth.filter(Number.isFinite).length;
assert.ok(edited > visible);
console.log({ visible, moved, edited });
renderer.dispose();
