import { Vector3 } from 'three';
import { estimateFlow, ringCentre, sectionAt } from './tract-probe.js';

function grid(ctx, project) {
  // 1 cm intervals in world coordinates, on the same plane as the cut.
  for (const major of [false, true]) {
    ctx.strokeStyle = major ? 'rgba(49,147,174,.55)' : 'rgba(49,147,174,.22)';
    ctx.lineWidth = major ? 1.25 : 1;
    ctx.beginPath();
    for (let i = -25; i <= 15; i++) {
      if ((i % 5 === 0) !== major) {
        continue;
      }
      ctx.moveTo(...project(0, i, -15));
      ctx.lineTo(...project(0, i, 15));
      if (i >= -15) {
        ctx.moveTo(...project(0, -25, i));
        ctx.lineTo(...project(0, 15, i));
      }
    }
    ctx.stroke();
  }
}

function arrows(ctx, project, mesh, start, end, flow) {
  if (flow < 1 || end <= start) {
    return;
  }
  const width = Math.min(5, Math.sqrt(flow / 40));
  const length = end - start;
  const count = Math.ceil(length / 6);
  ctx.strokeStyle = '#092f38';
  ctx.fillStyle = '#65ffca';
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const a = start + Math.round((length * i) / count);
    const b = start + Math.round((length * (i + 1)) / count);
    const [x, y] = project(...ringCentre(mesh, a));
    const [u, v] = project(...ringCentre(mesh, b));
    const size = Math.min(8, Math.hypot(u - x, v - y) * 0.45);
    ctx.save();
    ctx.translate((x + u) / 2, (y + v) / 2);
    ctx.rotate(Math.atan2(v - y, u - x));
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size, -width);
    ctx.lineTo(-size / 2, 0);
    ctx.lineTo(-size, width);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function highlight(ctx, project, mesh, index, cut) {
  const { ring, positions } = mesh;
  const start = index * ring;
  ctx.beginPath();
  for (let i = 0; i <= ring; i++) {
    const at = 3 * (start + (i % ring));
    const x = positions[at];
    if (!cut || x <= 1e-6) {
      ctx.lineTo(...project(x, positions[at + 1], positions[at + 2]));
    }
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#4c3117';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffca59';
  ctx.stroke();
}

function annotate(viewer, ctx, project, readings, ru) {
  const { layers, shape, tractMesh, noseMesh, section } = viewer;
  if (layers.airflow && viewer.frame.plan) {
    const { flow, oral, nasal } = estimateFlow(
      shape,
      viewer.frame.state,
      viewer.frame.plan.head ?? viewer.head
    );
    const port = shape.portIndex ?? shape.velumIndex;
    arrows(ctx, project, tractMesh, 0, port, flow);
    arrows(ctx, project, tractMesh, port, shape.areas.length - 1, oral);
    arrows(
      ctx,
      project,
      noseMesh,
      0,
      noseMesh.positions.length / (3 * noseMesh.ring) - 1,
      nasal
    );
    readings.push(
      ru
        ? `Поток ≈ ${Math.round(flow)} см³/с`
        : `Flow ≈ ${Math.round(flow)} cm³/s`
    );
  }
  if (layers.measure) {
    const { index, distance, area } = sectionAt(shape, layers.position);
    highlight(ctx, project, tractMesh, index, section === 'section');
    const cm = ru ? 'см' : 'cm';
    const approx = viewer.frame.tier?.solver === 'fdtd3d' ? '≈ ' : '';
    readings.push(
      `#${index + 1}/${shape.areas.length} · ${approx}${distance.toFixed(1)}/${shape.length.toFixed(1)} ${cm} · ${area.toFixed(2)} ${cm}²`,
      `${ru ? 'Губы' : 'Lips'} ${shape.lipOpening.toFixed(2)} ${cm}²`,
      `${ru ? 'Нёбо' : 'Velum'} ${shape.velumArea.toFixed(2)} ${cm}²`,
      `${ru ? 'Резцы' : 'Incisor gap'} ${shape.teeth.gap.toFixed(2)} ${cm}`
    );
  }
}

// Draw annotations after the camera has been updated, including on the
// software renderer. They follow the same mesh buffers as the lit surfaces.
export class TractOverlay {
  constructor(container) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
    });
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
  }

  resize(width, height) {
    const scale = Math.min(2, globalThis.devicePixelRatio ?? 1);
    this.canvas.width = width * scale;
    this.canvas.height = height * scale;
    this.ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    this.width = width;
    this.height = height;
  }

  draw(viewer) {
    const { ctx, width, height } = this;
    if (!ctx || !width || !height) {
      return;
    }
    ctx.clearRect(0, 0, width, height);
    const { layers, shape, camera } = viewer;
    if (!shape) {
      return;
    }
    const point = new Vector3();
    const project = (x, y, z) => {
      point.set(x, y, z).project(camera);
      return [((1 + point.x) * width) / 2, ((1 - point.y) * height) / 2];
    };
    const ru = layers.locale === 'ru';
    const readings = [];
    if (layers.grid) {
      grid(ctx, project);
      readings.push(ru ? 'Сетка 1 см' : 'Grid 1 cm');
    }
    if (layers.pressure && viewer.pressureVisible) {
      readings.push(
        ru
          ? 'Относительное давление RMS · синий → красный'
          : 'Relative RMS pressure · blue → red'
      );
    } else if (layers.pressure && viewer.frame.plan) {
      readings.push(
        ru
          ? 'Поле давления не отображается'
          : 'Pressure field hidden or unavailable'
      );
    }
    annotate(viewer, ctx, project, readings, ru);
    if (layers.output) {
      const text = readings.join(' · ');
      if (layers.output.textContent !== text) {
        layers.output.textContent = text;
      }
    }
  }
}
