/**
 * three.js view of the simulated head: a translucent low-poly skin, the
 * vocal and nasal tract tubes coloured by acoustic pressure, the lips,
 * teeth, tongue, hard and soft palate and (with the 3D solver) the
 * pressure in every air voxel. The tract, tongue and velum follow the
 * articulation plan frame by frame; the jaw, lower teeth and lips are
 * optional. The microphone is a small sphere and the box around the head a
 * wireframe.
 */

import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Vector3,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
} from 'three';
import { TractOverlay } from './tract-overlay.js';
import { playbackNose, playbackShape, voxelPath } from './tract-probe.js';
import { prepareMeshes } from './prepare-meshes.js';
import { createRenderer } from './renderer.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { headMeshSteps } from '../../../../src/geometry/mesh.js';
import {
  REST_GAP,
  anatomyMeshes,
  deformJaw,
  enclosureBounds,
  headLandmarks,
  jawOpenness,
  lipsMesh,
  lowerTeethMesh,
  microphonePosition,
  nasalCenterline,
  noseAxes,
  noseShape,
  tractAxes,
  tractCenterline,
  tongueMesh,
  tractShape,
  tubeMesh,
  updateTubeMesh,
  velumMesh,
} from '../../../../src/index.js';

const LOW = new Color(0.16, 0.32, 0.62);
const MID = new Color(0.98, 0.78, 0.25);
const HIGH = new Color(0.92, 0.2, 0.12);
const TARGET = [0, -5, 2];
/** Materials of the articulators inside the mouth. */
const ANATOMY_COLORS = {
  upperTeeth: { color: 0xf2ead8, roughness: 0.35 },
  lowerTeeth: { color: 0xf2ead8, roughness: 0.35 },
  tongue: { color: 0xc4646e, roughness: 0.7 },
  palate: { color: 0xd88a8a, roughness: 0.6 },
  velum: { color: 0xd47d84, roughness: 0.6 },
};

/** Map 0..1 to a blue -> amber -> red ramp. */
export function pressureColor(value, out) {
  const v = Math.min(1, Math.max(0, value));
  if (v < 0.5) {
    return out.copy(LOW).lerp(MID, v * 2);
  }
  return out.copy(MID).lerp(HIGH, (v - 0.5) * 2);
}

function geometryFrom(mesh, colors = false) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(Float32Array.from(mesh.positions), 3)
  );
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  if (colors) {
    const count = mesh.positions.length / 3;
    geometry.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(count * 3).fill(0.6), 3)
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Normalises field values with a slowly decaying peak. */
class Normalizer {
  constructor() {
    this.peak = 1e-9;
  }

  update(values) {
    let max = 0;
    for (const value of values) {
      max = Math.max(max, Math.abs(value));
    }
    this.peak = Math.max(max, this.peak * 0.97, 1e-9);
    return this.peak;
  }
}

function colorTube(geometry, ring, values, peak) {
  const colors = geometry.getAttribute('color');
  const sections = colors.count / ring;
  const color = new Color();
  for (let section = 0; section < sections; section++) {
    const position = sections > 1 ? section / (sections - 1) : 0;
    const value = values?.length
      ? values[Math.round(position * (values.length - 1))] / peak
      : 0;
    pressureColor(Math.sqrt(value), color);
    for (let step = 0; step < ring; step++) {
      colors.setXYZ(section * ring + step, color.r, color.g, color.b);
    }
  }
  colors.needsUpdate = true;
}

// Keep the previous head live until we can replace every part together.
// No partly built geometry is attached to a renderer or allocated on the GPU.
function* buildHead(head, lod) {
  const next = {};
  next.head = head;
  next.lod = lod;
  const skin = yield* headMeshSteps(head, { lod });
  yield;
  next.skinBase = Float32Array.from(skin.positions);
  const skinGeometry = geometryFrom(skin);
  next.skin = new Mesh(
    skinGeometry,
    new MeshStandardMaterial({
      color: 0xe8b796,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: DoubleSide,
      flatShading: true,
    })
  );
  next.skin.renderOrder = 2;
  const wire = new Mesh(
    skinGeometry,
    new MeshBasicMaterial({
      color: 0x9a6a50,
      wireframe: true,
      transparent: true,
      opacity: 0.18,
    })
  );
  next.wire = wire;
  wire.renderOrder = 3;

  yield;
  const neutral = tractShape({}, head);
  // The palate and the back of the pharynx stay put; the tongue moves.
  next.tractAxes = tractAxes(head, neutral.areas);
  next.tractMesh = tubeMesh(
    tractCenterline(head, {
      sections: neutral.areas.length,
      length: neutral.length,
    }),
    neutral.areas,
    { lod, axes: next.tractAxes }
  );
  next.tract = new Mesh(
    geometryFrom(next.tractMesh, true),
    new MeshStandardMaterial({ vertexColors: true, side: DoubleSide })
  );
  yield;
  const nose = noseShape(head);
  next.portFraction = (neutral.velumIndex + 0.5) / neutral.areas.length;
  next.restLength = neutral.length;
  next.noseTier = null;
  next.rise = undefined;
  const velumDistance = next.portFraction * neutral.length;
  next.noseMesh = tubeMesh(
    nasalCenterline(head, {
      sections: nose.areas.length,
      velumDistance,
      length: nose.length,
      tractLength: neutral.length,
    }),
    nose.areas,
    { lod, axes: noseAxes }
  );
  next.nose = new Mesh(
    geometryFrom(next.noseMesh, true),
    new MeshStandardMaterial({ vertexColors: true, side: DoubleSide })
  );
  yield;
  next.restLipArea = neutral.lipOpening;
  next.lips = new Mesh(
    geometryFrom(lipsMesh(head, { area: neutral.areas.at(-1), lod })),
    new MeshStandardMaterial({
      color: 0xc0505a,
      roughness: 0.6,
      side: DoubleSide,
    })
  );
  yield;
  next.anatomy = {};
  const organs = anatomyMeshes(head, { lod, shape: neutral });
  yield;
  for (const mesh of organs) {
    next.anatomy[mesh.name] = new Mesh(
      geometryFrom(mesh),
      new MeshStandardMaterial({
        ...ANATOMY_COLORS[mesh.name],
        roughness:
          ANATOMY_COLORS[mesh.name].roughness *
          (1.3 - 0.6 * (head.surfaceMoisture ?? 0.5)),
        side: DoubleSide,
      })
    );
    yield;
  }
  next.anatomyState = { gap: head.restGap ?? REST_GAP, velum: 0 };

  colorTube(next.tract.geometry, next.tractMesh.ring, null, 1);
  colorTube(next.nose.geometry, next.noseMesh.ring, null, 1);

  return next;
}

export class HeadViewer {
  /**
   * @param {HTMLElement} container
   */
  constructor(container) {
    this.container = container;
    this.renderer = createRenderer();
    container.appendChild(this.renderer.domElement);
    this.overlay = new TractOverlay(container);
    this.layers = { pressure: true };
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(32, 1, 1, 600);
    this.camera.position.set(62, 4, 26);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...TARGET);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => {
      this.dirty = true;
    });
    this.controls.update();
    this.scene.add(new AmbientLight(0xffffff, 0.35));
    this.scene.add(new HemisphereLight(0xfff4e6, 0x334455, 1.2));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 40, 50);
    this.scene.add(sun);
    this.group = new Group();
    this.scene.add(this.group);
    this.listeningGroup = new Group();
    this.scene.add(this.listeningGroup);
    this.listening = {};
    this.normalizer = new Normalizer();
    this.cellNormalizer = new Normalizer();
    this.cells = null;
    this.dirty = true;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  resize() {
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) {
      return;
    }
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.overlay.resize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  #clear() {
    for (const child of [...this.group.children]) {
      child.geometry?.dispose();
      child.material?.dispose();
      this.group.remove(child);
    }
    this.cellPoints = null;
  }

  /**
   * Build the meshes for a head at a mesh level of detail.
   * @param {object} head Head configuration.
   * @param {number} lod 0..3
   * @param {() => void} ready Called after the replacement is attached.
   * @returns {() => void} Cancel a superseded build.
   */
  setHead(head, lod, ready) {
    const parts = buildHead(head, lod);
    return prepareMeshes(
      parts,
      (next) => {
        this.#clear();
        Object.assign(this, next);
        this.group.add(
          ...Object.values(this.anatomy),
          this.tract,
          this.nose,
          this.lips,
          this.skin,
          this.wire
        );
        this.#finishHead();
        ready();
      },
      !this.head
    );
  }

  #finishHead() {
    if (this.cells) {
      this.setCells(this.cells);
    }
    this.setListening(this.listening);
    this.setSection(this.section);
    this.dirty = true;
  }

  setLayers(layers) {
    this.layers = layers;
    this.#refreshField();
    this.dirty = true;
  }

  #refreshField() {
    if (this.frame && this.head) {
      const { field, showCells } = this.frame;
      this.#updateField(this.layers.pressure ? field : null, showCells);
    }
  }

  /** A sagittal clipping plane follows the same live tract and teeth. */
  setSection(section = 'full') {
    this.section = section;
    const cut = section === 'section';
    this.renderer.clippingPlanes = cut
      ? [new Plane(new Vector3(-1, 0, 0), 0)]
      : [];
    if (!this.skin) {
      return;
    }
    this.skin.visible = section === 'full';
    this.wire.visible = section === 'full';
    this.lips.visible = section !== 'air';
    for (const organ of Object.values(this.anatomy)) {
      organ.visible = section !== 'air';
    }
    this.tract.visible = section !== 'organs';
    this.nose.visible = section !== 'organs';
    this.#refreshField();
    this.dirty = true;
  }

  focus(section) {
    this.setSection(section);
    if (section === 'full') {
      this.camera.position.set(62, 4, 26);
      this.controls.target.set(...TARGET);
    } else {
      this.camera.position.set(39, -5, section === 'section' ? 3 : 16);
      this.controls.target.set(0, -6, 3);
    }
    this.controls.update();
  }

  /**
   * Show the microphone and the box around the head.
   * @param {{microphone?: object, enclosure?: object}} listening
   *   The listening options of synthesize.
   */
  setListening(listening) {
    this.listening = listening ?? {};
    for (const child of [...this.listeningGroup.children]) {
      child.geometry.dispose();
      child.material.dispose();
      this.listeningGroup.remove(child);
    }
    if (!this.head) {
      return;
    }
    const { microphone, enclosure } = this.listening;
    const marker = new Mesh(
      new SphereGeometry(0.8, 12, 8),
      new MeshStandardMaterial({ color: 0x40464f, metalness: 0.6 })
    );
    marker.position.set(
      ...microphonePosition(microphone, headLandmarks(this.head).lips)
    );
    this.listeningGroup.add(marker);
    let box = null;
    try {
      box = enclosure ? enclosureBounds(this.head, enclosure) : null;
    } catch {
      // The settings panel explains why the box does not fit.
    }
    if (box) {
      const size = box.high.map((value, axis) => value - box.low[axis]);
      const edges = new LineSegments(
        new EdgesGeometry(new BoxGeometry(...size)),
        new LineBasicMaterial({ color: 0x5a7fa8 })
      );
      edges.position.set(
        ...box.low.map((value, axis) => value + size[axis] / 2)
      );
      this.listeningGroup.add(edges);
    }
    this.dirty = true;
  }

  /**
   * Voxel cells of the 3D solver (positions in cm, kinds 0 tract, 1 nose, 2 air).
   * @param {{positions: Float32Array, kinds: Uint8Array}|null} cells
   */
  setCells(cells) {
    if (this.cellPoints) {
      this.group.remove(this.cellPoints);
      this.cellPoints.geometry.dispose();
      this.cellPoints.material.dispose();
      this.cellPoints = null;
    }
    if (this.cells !== cells) {
      this.rise = undefined;
    }
    this.cells = cells;
    this.dirty = true;
    if (!cells) {
      return;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(cells.positions, 3));
    geometry.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(cells.positions.length).fill(0.4), 3)
    );
    this.cellPoints = new Points(
      geometry,
      new PointsMaterial({
        size: 0.55,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.cellPoints.visible = false;
    this.cellPoints.renderOrder = 1;
    this.group.add(this.cellPoints);
    this.dirty = true;
  }

  #updateTube(name, path, areas, axes) {
    const key = `${name}Mesh`;
    const mesh = this[key];
    const object = this[name];
    const options = { lod: this.lod, axes };
    // A tier change can resize either tube. Keep the rest of the head live.
    if (path.count * mesh.ring * 3 !== mesh.positions.length) {
      this[key] = tubeMesh(path, areas, options);
      object.geometry.dispose();
      object.geometry = geometryFrom(this[key], true);
      return;
    }
    updateTubeMesh(mesh, path, areas, options);
    const attribute = object.geometry.getAttribute('position');
    attribute.array.set(mesh.positions);
    attribute.needsUpdate = true;
    object.geometry.computeVertexNormals();
  }

  #updateNose(tier, shape) {
    const port = tier?.solver === 'waveguide' ? shape.velumArea : 0;
    if (tier === this.noseTier && port === this.nosePort) {
      return;
    }
    const nose = playbackNose(this.head, tier, port);
    if (tier !== this.noseTier || !this.nosePath) {
      const tractLength =
        tier?.solver === 'fdtd3d'
          ? this.head.vocalTractLength
          : this.restLength;
      this.nosePath = nasalCenterline(this.head, {
        sections: nose.areas.length,
        velumDistance: this.portFraction * tractLength,
        length: nose.length,
        tractLength,
      });
    }
    this.nosePort = port;
    this.noseTier = tier;
    this.#updateTube('nose', this.nosePath, nose.areas, noseAxes);
  }

  #updateTract({ state, plan, tier }) {
    const shape = playbackShape(state, plan?.head ?? this.head, tier);
    const voxel = tier?.solver === 'fdtd3d';
    const previous =
      tier === this.frame?.tier && plan === this.frame?.plan
        ? this.rise
        : undefined;
    const path = voxel
      ? voxelPath(this.head, shape, tier, previous)
      : tractCenterline(this.head, {
          sections: shape.areas.length,
          length: shape.length,
        });
    this.rise = path.rise;
    if (voxel) {
      // The nasal opening and incisors stay fixed on the rest voxel grid.
      const distance =
        path.length - (1 - this.portFraction) * this.head.vocalTractLength;
      shape.portIndex = Math.floor((distance * path.count) / path.length);
      shape.teeth.start += path.length - shape.length;
      shape.teeth.end += path.length - shape.length;
      shape.length = path.length;
    }
    this.#updateTube('tract', path, shape.areas, this.tractAxes);
    this.#updateNose(tier, shape);
    return shape;
  }

  #setPositions(name, mesh) {
    const target = this.anatomy[name].geometry;
    const attribute = target.getAttribute('position');
    attribute.array.set(mesh.positions);
    attribute.needsUpdate = true;
    target.computeVertexNormals();
  }

  /** Tongue, soft palate and (with the jaw) the lower teeth. */
  #updateAnatomy(shape, state, gap) {
    this.#setPositions(
      'tongue',
      tongueMesh(this.head, { lod: this.lod, shape })
    );
    const velum = state.velum ?? 0;
    if (velum !== this.anatomyState.velum) {
      this.anatomyState.velum = velum;
      this.#setPositions(
        'velum',
        velumMesh(this.head, { lod: this.lod, velum })
      );
    }
    if (gap !== this.anatomyState.gap) {
      this.anatomyState.gap = gap;
      this.#setPositions(
        'lowerTeeth',
        lowerTeethMesh(this.head, { lod: this.lod, gap })
      );
    }
  }

  #updateMouth(shape, state, animate) {
    const area = animate ? shape.areas.at(-1) : this.restLipArea;
    // The jaw carries the chin and the lower teeth to the acoustic gap.
    const rest = this.head.restGap ?? REST_GAP;
    const gap = animate ? (shape.teeth?.gap ?? rest) : rest;
    const openness = animate ? jawOpenness(gap, this.head) : 0.15;
    this.#updateAnatomy(shape, state, gap);
    const skin = this.skin.geometry.getAttribute('position');
    deformJaw(this.skinBase, skin.array, this.head, openness);
    skin.needsUpdate = true;
    this.skin.geometry.computeVertexNormals();
    const lips = lipsMesh(this.head, {
      area,
      rounding: animate ? (state.rounding ?? 0) : 0,
      protrusion: animate ? shape.articulators?.lipProtrusion : 0,
      lod: this.lod,
    });
    const attribute = this.lips.geometry.getAttribute('position');
    attribute.array.set(lips.positions);
    attribute.needsUpdate = true;
    this.lips.geometry.computeVertexNormals();
  }

  #updateField(field, showCells) {
    const waveguide =
      field && !this.cells && field.pressure.length === this.shape?.areas.length
        ? field
        : null;
    this.pressureVisible = Boolean(waveguide && this.tract.visible);
    const peak = waveguide ? this.normalizer.update(waveguide.pressure) : 1;
    colorTube(
      this.tract.geometry,
      this.tractMesh.ring,
      waveguide?.pressure,
      peak
    );
    colorTube(this.nose.geometry, this.noseMesh.ring, waveguide?.nose, peak);
    if (!this.cellPoints) {
      return;
    }
    this.cellPoints.visible = Boolean(
      showCells &&
      field &&
      this.tract.visible &&
      field.pressure.length * 3 === this.cells.positions.length
    );
    this.pressureVisible = this.cellPoints.visible;
    if (!this.cellPoints.visible) {
      return;
    }
    const cellPeak = this.cellNormalizer.update(field.pressure);
    const colors = this.cellPoints.geometry.getAttribute('color');
    const color = new Color();
    for (let index = 0; index < field.pressure.length; index++) {
      pressureColor(Math.sqrt(field.pressure[index] / cellPeak), color);
      colors.setXYZ(index, color.r, color.g, color.b);
    }
    colors.needsUpdate = true;
  }

  /**
   * Update the meshes for an articulator state and pressure field.
   * @param {{state: object, field: object|null, plan?: object, tier?: object, animateMouth: boolean, showCells: boolean}} frame
   */
  update(frame) {
    if (!this.head) {
      return;
    }
    this.shape = this.#updateTract(frame);
    this.frame = frame;
    this.#updateMouth(this.shape, frame.state, frame.animateMouth);
    this.#refreshField();
    this.dirty = true;
  }

  /** Render if anything changed; returns whether a frame was drawn. */
  render(force = false) {
    this.controls.update();
    if (!this.dirty && !force) {
      return false;
    }
    if (this.renderer.nextFrame > performance.now()) {
      return false;
    }
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    this.overlay.draw(this);
    // Copy both layers before WebGL discards the presented frame.
    this.onBroadcastFrame?.(this.renderer.domElement, this.overlay.canvas);
    return true;
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.#clear();
    this.head = null;
    this.setListening({});
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.canvas.remove();
  }
}
