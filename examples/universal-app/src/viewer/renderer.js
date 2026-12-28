import {
  BackSide,
  Color,
  DoubleSide,
  Matrix3,
  Matrix4,
  Vector3,
  WebGLRenderer,
} from 'three';
import { triangle } from './cpu-raster.js';
import { hardwareContext } from './graphics-context.js';

function project(mesh, frame, view, plane) {
  const { normal, position, uv } = mesh.geometry.attributes;
  const v = new Vector3();
  const rotation = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const light = new Vector3(0.36, 0.53, 0.77);
  const data = frame.vertices;
  for (let index = 0; index < position.count; index++) {
    const i = index * 7;
    mesh.getVertexPosition(index, v).applyMatrix4(mesh.matrixWorld);
    data[i + 6] = plane ? plane.distanceToPoint(v) : 1;
    v.applyMatrix4(view);
    data[i] = (1 + v.x) * 0.5 * frame.width;
    data[i + 1] = (1 - v.y) * 0.5 * frame.height;
    data[i + 2] = v.z;
    data[i + 3] = normal
      ? 0.73 +
        0.33 *
          v
            .fromBufferAttribute(normal, index)
            .applyNormalMatrix(rotation)
            .dot(light)
      : 1;
    if (uv) {
      data[i + 4] = uv.getX(index);
      data[i + 5] = uv.getY(index);
    }
  }
}

function rgb(color, target) {
  color.convertLinearToSRGB();
  target[0] = color.r * 255;
  target[1] = color.g * 255;
  target[2] = color.b * 255;
}

const textures = new WeakMap();
function readTexture(image) {
  if (!image?.getContext) {
    return null;
  }
  if (!textures.has(image)) {
    textures.set(
      image,
      image.getContext('2d').getImageData(0, 0, image.width, image.height)
    );
  }
  return textures.get(image);
}

function drawMesh(mesh, frame) {
  const { geometry } = mesh;
  const material = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;
  const { side, opacity } = material;
  const surface = {
    pixel: [255, 255, 255],
    texture: readTexture(material.map?.image),
    opacity,
    side: side === DoubleSide ? 0 : side === BackSide ? -1 : 1,
  };
  const color = new Color();
  if (material.color) {
    rgb(color.copy(material.color), surface.pixel);
  }
  const index = geometry.index?.array;
  const count = index?.length ?? geometry.attributes.position.count;
  for (let i = 0; i < count - 2; i += 3) {
    const a = index ? index[i] : i;
    if (material.vertexColors && geometry.attributes.color) {
      rgb(
        color.fromBufferAttribute(geometry.attributes.color, a),
        surface.pixel
      );
    }
    triangle(
      frame,
      surface,
      a,
      index ? index[i + 1] : i + 1,
      index ? index[i + 2] : i + 2
    );
  }
}

// Sample at most 24k voxel centres on the software path.
function drawField(points, frame, view, plane) {
  const { position, color } = points.geometry.attributes;
  const v = new Vector3();
  const tint = new Color();
  const pixel = [0, 0, 0];
  const step = Math.ceil(position.count / 24000);
  for (let i = 0; i < position.count; i += step) {
    v.fromBufferAttribute(position, i).applyMatrix4(points.matrixWorld);
    if (plane && plane.distanceToPoint(v) < 0) {
      continue;
    }
    v.applyMatrix4(view);
    if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) >= 1) {
      continue;
    }
    const x = Math.floor((v.x + 1) * 0.5 * frame.width);
    const y = Math.floor((1 - v.y) * 0.5 * frame.height);
    const index = y * frame.width + x;
    if (v.z >= frame.depth[index]) {
      continue;
    }
    frame.depth[index] = v.z;
    rgb(tint.fromBufferAttribute(color, i), pixel);
    frame.data.set(pixel, 4 * index);
    frame.data[4 * index + 3] = 230;
  }
}

/** Bounded-resolution CPU preview. Shares the camera, morph targets,
 * portrait UVs, cut plane and pressure-coloured tract with WebGL. */
export class CanvasRenderer {
  constructor(canvas) {
    this.domElement = canvas;
    this.nextFrame = 0;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) {
      throw new Error('No canvas available');
    }
    this.clippingPlanes = [];
    this.frame = null;
    this.vertices = new Float32Array(0);
  }
  setSize(width, height) {
    const scale = Math.min(1, 480 / Math.max(width, height));
    const w = Math.max(1, Math.round(scale * width));
    const h = Math.max(1, Math.round(scale * height));
    this.domElement.width = w;
    this.domElement.height = h;
    const image = this.ctx.createImageData(w, h);
    this.frame = {
      image,
      data: image.data,
      depth: new Float32Array(w * h),
      width: w,
      height: h,
    };
  }
  render(scene, camera) {
    const { frame } = this;
    if (!frame) {
      return;
    }
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    const view = new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    const started = performance.now();
    frame.data.fill(0);
    frame.depth.fill(Infinity);
    const meshes = [];
    scene.traverseVisible((object) => {
      if (
        (object.isMesh && !object.material.wireframe) ||
        (object.isPoints && object.geometry.attributes.color)
      ) {
        meshes.push(object);
      }
    });
    meshes.sort((a, b) => a.renderOrder - b.renderOrder);
    for (const mesh of meshes) {
      if (mesh.isPoints) {
        drawField(mesh, frame, view, this.clippingPlanes[0]);
        continue;
      }
      const length = mesh.geometry.attributes.position.count * 7;
      if (length > this.vertices.length) {
        this.vertices = new Float32Array(length);
      }
      frame.vertices = this.vertices;
      project(mesh, frame, view, this.clippingPlanes[0]);
      drawMesh(mesh, frame);
    }
    this.ctx.putImageData(frame.image, 0, 0);
    // Reserve time for audio and input when drawing on the main thread.
    this.nextFrame =
      started + Math.max(1000 / 24, 3 * (performance.now() - started));
  }
  dispose() {
    this.frame = null;
    this.vertices = null;
  }
}

export function createRenderer() {
  const canvas = document.createElement('canvas');
  const options = { antialias: true, alpha: true };
  try {
    const context = hardwareContext(canvas, options);
    if (context) {
      const renderer = new WebGLRenderer({ canvas, context, ...options });
      renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio ?? 1));
      return renderer;
    }
  } catch {
    // The browser can expose WebGL2 but fail to allocate its context.
  }
  return new CanvasRenderer(document.createElement('canvas'));
}
