import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from 'three';

/** Swept locks. The irregular hairline climbs at the temples, then
 * descends past the ears to the nape. Fold the last row into the scalp. */
export function hairMesh() {
  const geometry = new BufferGeometry();
  const positions = [];
  const colors = [];
  const indices = [];
  const columns = 192;
  const rows = 32;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    for (let col = 0; col <= columns; col++) {
      const angle = (col / columns) * 2 * Math.PI;
      const front = Math.cos(angle);
      const side = Math.sin(angle);
      const wave = angle + 0.46 * (1 - t);
      const ridge = Math.sin(31 * wave + 1.8 * Math.sin(wave * 4));
      const sweep = Math.cos(8 * wave + 0.5 * side);
      const peak = 0.48 * Math.sin(Math.PI * t);
      const band = 1.48 - 0.52 * front + 0.14 * side * front + 0.035 * sweep;
      const phi = t * band;
      const radius =
        row === rows
          ? 0.94
          : 1.06 + peak * (0.08 + 0.045 * ridge + 0.038 * sweep);
      const [x, y, z] = [
        7.4 * Math.sin(phi) * side,
        10.2 * Math.cos(phi),
        8.6 * Math.sin(phi) * front,
      ];
      positions.push(
        x * radius - 0.75 * (1 - t),
        y * radius + 0.58 * (1 - t),
        z * radius
      );
      const shade = 0.81 + peak * (0.48 * ridge + 0.36 * sweep);
      colors.push(0.073 * shade, 0.042 * shade, 0.032 * shade);
      if (row < rows && col < columns) {
        const i = row * (columns + 1) + col;
        const j = i + columns + 1;
        indices.push(i, j, i + 1, i + 1, j, j + 1);
      }
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
  );
}

/** Soft variation under the eyes, over the cheekbones and around the nose. */
export function complexion(mesh) {
  const colors = [];
  const position = mesh.geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i));
    const y = position.getY(i);
    const patch = (u, v, w, h) =>
      Math.exp(-(((x - u) / w) ** 2 + ((y - v) / h) ** 2));
    const front = Math.max(0, Math.min(1, position.getZ(i) / 4));
    const blush =
      front * (patch(3.9, -1.1, 2.1, 1.6) + 0.51 * patch(0, -2, 1.45, 1));
    const shadow =
      front *
      (0.17 * patch(2.9, 1.58, 1.99, 1.22) +
        0.22 * patch(0, -2.57, 1.3, 0.42) +
        0.11 * patch(0, -5.82, 2, 0.56));
    colors.push(
      0.81 + 0.07 * blush - shadow,
      0.47 - 0.13 * blush - 0.74 * shadow,
      0.33 - 0.077 * blush - 0.58 * shadow
    );
  }
  mesh.geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  mesh.material.vertexColors = true;
  mesh.material.color.set(0xffffff);
}
