/** Software z buffer. Each projected vertex holds x, y, depth, light,
 * texture u and v, and signed distance from the sagittal plane. */
const STRIDE = 7;

function texturePixel(texture, u, v) {
  const x = Math.min(
    texture.width - 1,
    Math.max(0, Math.floor(u * texture.width))
  );
  const y = Math.min(
    texture.height - 1,
    Math.max(0, Math.floor((1 - v) * texture.height))
  );
  return (y * texture.width + x) * 4;
}

function paint(frame, surface, index, a, b, c) {
  const { data, vertices } = frame;
  const { pixel, texture, opacity } = surface;
  const { i, j, k } = surface;
  const value = (offset) =>
    a * vertices[i + offset] +
    b * vertices[j + offset] +
    c * vertices[k + offset];
  const light = value(3);
  const source = texture ? texture.data : pixel;
  const at = texture ? texturePixel(texture, value(4), value(5)) : 0;
  const offset = 4 * index;
  const blend = opacity < 1 && data[offset + 3] ? opacity : 1;
  for (let channel = 0; channel < 3; channel++) {
    data[offset + channel] =
      source[at + channel] * light * blend +
      data[offset + channel] * (1 - blend);
  }
  data[offset + 3] = Math.max(255 * opacity, data[offset + 3]);
}

function fill(frame, surface, bounds) {
  const { i, j, k, area } = surface;
  const { vertices: v, depth, width } = frame;
  const [left, right, top, bottom] = bounds;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const dx = x + 0.5 - v[k];
      const dy = y + 0.5 - v[k + 1];
      const a = ((v[j + 1] - v[k + 1]) * dx - (v[j] - v[k]) * dy) / area;
      const b = ((v[i] - v[k]) * dy - (v[i + 1] - v[k + 1]) * dx) / area;
      const c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) {
        continue;
      }
      const z = a * v[i + 2] + b * v[j + 2] + c * v[k + 2];
      const index = y * width + x;
      if (z < -1 || z > 1 || z >= depth[index]) {
        continue;
      }
      if (a * v[i + 6] + b * v[j + 6] + c * v[k + 6] < 0) {
        continue;
      }
      depth[index] = z;
      paint(frame, surface, index, a, b, c);
    }
  }
}

export function triangle(frame, surface, first, second, third) {
  const v = frame.vertices;
  const i = first * STRIDE;
  const j = second * STRIDE;
  const k = third * STRIDE;
  const area =
    (v[j + 1] - v[k + 1]) * (v[i] - v[k]) -
    (v[j] - v[k]) * (v[i + 1] - v[k + 1]);
  // Projected y increases downwards. Front-facing triangles turn clockwise.
  if (Math.abs(area) < 1e-7 || area * surface.side > 0) {
    return;
  }
  surface.i = i;
  surface.j = j;
  surface.k = k;
  surface.area = area;
  fill(frame, surface, [
    Math.max(0, Math.floor(Math.min(v[i], v[j], v[k]))),
    Math.min(frame.width - 1, Math.ceil(Math.max(v[i], v[j], v[k]))),
    Math.max(0, Math.floor(Math.min(v[i + 1], v[j + 1], v[k + 1]))),
    Math.min(
      frame.height - 1,
      Math.ceil(Math.max(v[i + 1], v[j + 1], v[k + 1]))
    ),
  ]);
}
