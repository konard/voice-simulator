import { CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from 'three';
import { projection } from './portrait.js';

const unit = (v) => Math.max(0, Math.min(1, v));
const bell = (offset, radius) => Math.exp(-((offset / radius) ** 2));

/** Smooth relief in rest coordinates so speech can still use relative
 * morph deltas. Keep the lip seam in the original plane. */
function relief(x, y, nose) {
  const side = Math.abs(x);
  const bridge = 0.96 * bell(x, 0.85) * bell(y - 0.05, 2.35);
  const tip = 1.63 * bell(x, 0.94) * bell(y + 1.78, 0.92);
  const wing = 0.82 * bell(side - 1.04, 0.49) * bell(y + 2.03, 0.5);
  const socket =
    bell(side - 2.9, 1.54) *
    (0.39 * bell(y - 2.84, 0.61) - 0.27 * bell(y - 1.57, 0.63));
  const cheek = 0.57 * bell(side - 3.61, 1.76) * bell(y + 0.45, 1.93);
  const philtrum = 0.13 * bell(side - 0.32, 0.21) * bell(y + 3.21, 0.64);
  const chin = 1.1 * bell(x, 2.5) * bell(y + 7.92, 1.34);
  return nose * (bridge + tip + wing) + socket + cheek + philtrum + chin;
}

export function shapeFace(model, head) {
  const {
    headWidth,
    headHeight,
    noseLength,
    mouthWidth,
    lipThickness,
    tongueSize,
  } = head;
  model.scale.set(headWidth, headHeight, Math.sqrt(headWidth * headHeight));
  const geometry = model.getObjectByName('Head').geometry;
  const position = geometry.attributes.position;
  const rest = geometry.userData.rest ?? position.array.slice();
  geometry.userData.rest = rest;
  for (let i = 0; i < position.count; i++) {
    const x = rest[i * 3];
    const y = rest[i * 3 + 1];
    const z = rest[i * 3 + 2];
    if (z <= 0) {
      continue;
    }
    const share =
      unit((5.6 - Math.abs(x)) / 3) * unit((3 - Math.abs(y + 4.6)) / 2);
    const width = 1 + share * (mouthWidth - 1);
    position.setXYZ(
      i,
      x * width,
      y,
      z + unit(z / 3) * relief(x, y, noseLength)
    );
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  for (const name of ['UpperLip', 'LowerLip']) {
    const lip = model.getObjectByName(name);
    lip.scale.set(mouthWidth, lipThickness, 1);
    lip.position.y = 4.6 * (lipThickness - 1);
  }
  for (const name of ['UpperTeeth', 'LowerTeeth']) {
    model.getObjectByName(name).scale.x = mouthWidth;
  }
  model.getObjectByName('Tongue').scale.x = tongueSize;
  for (const node of model.children) {
    if (node.name === 'Nostril') {
      node.position.z = 8.33 + 1.06 * noseLength;
    }
  }
}

function cheekColor(canvas, project) {
  const ctx = canvas.getContext('2d');
  const [x, y] = project(-3.1, -1.2);
  const sample = ctx.getImageData(
    Math.max(0, Math.min(canvas.width - 5, x)),
    Math.max(0, Math.min(canvas.height - 5, y)),
    5,
    5
  ).data;
  return [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = c; i < sample.length; i += 4) {
      sum += sample[i];
    }
    return Math.round(sum / 25);
  });
}

/** Blend the front projection to sampled cheek colour near the temples.
 * Back-facing vertices use a reserved swatch outside the photo. */
export function applyTexture(model, { canvas, points }) {
  const project = projection(points);
  const cheek = cheekColor(canvas, project);
  const atlas = document.createElement('canvas');
  atlas.width = canvas.width + 16;
  atlas.height = canvas.height;
  const ctx = atlas.getContext('2d');
  const color = `rgb(${cheek.join(',')})`;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  ctx.drawImage(canvas, 0, 0);
  ctx.save();
  ctx.translate(...project(0, 0));
  ctx.scale(
    (points.rightCheek[0] - points.leftCheek[0]) / 2,
    points.chin[1] - project(0, 0)[1]
  );
  const fade = ctx.createRadialGradient(0, 0, 0.68, 0, 0, 1);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(1, color);
  ctx.fillStyle = fade;
  ctx.fillRect(-4096, -4096, 8192, 8192);
  ctx.restore();
  const texture = new CanvasTexture(atlas);
  texture.colorSpace = SRGBColorSpace;
  for (const name of ['Head', 'UpperLip', 'LowerLip']) {
    const mesh = model.getObjectByName(name);
    const position = mesh.geometry.attributes.position;
    const uv = [];
    for (let i = 0; i < position.count; i++) {
      const [x, y] = project(position.getX(i), position.getY(i));
      uv.push(
        position.getZ(i) <= 0 ? 1 : unit(x / atlas.width),
        1 - unit(y / atlas.height)
      );
    }
    mesh.geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    mesh.material.color.set(0xffffff);
    mesh.material.map = texture;
  }
  for (const mesh of model.children) {
    if (mesh.name === 'Skin') {
      mesh.material.color.setStyle(color);
    }
  }
}
