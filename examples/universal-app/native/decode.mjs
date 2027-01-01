import { Buffer } from 'node:buffer';
/** Decode one exported scan at a time. All coordinates are camera-relative. */
function rectifier(frame) {
  if (!frame.lensDistortion) {
    return (u, v) => [u, v];
  }
  const bytes = Buffer.from(frame.lensDistortion, 'base64');
  if (!bytes.length || bytes.length % 4) {
    throw new Error('Invalid distortion calibration');
  }
  const [x, y] = frame.distortionCenter;
  const radius = Math.hypot(
    Math.max(x, frame.referenceWidth - x),
    Math.max(y, frame.referenceHeight - y)
  );
  const last = bytes.length / 4 - 1;
  return (u, v) => {
    const t = last * Math.min(1, Math.hypot(u - x, v - y) / radius);
    const lo = Math.floor(t);
    const a = bytes.readFloatLE(4 * lo);
    const b = bytes.readFloatLE(4 * Math.min(last, lo + 1));
    const delta = a + (b - a) * (t - lo);
    return [u + delta * (u - x), v + delta * (v - y)];
  };
}

/** Convert depth in mm to XYZ in metres. Missing samples are skipped. */
export function* points(frame) {
  const {
    width,
    height,
    step,
    referenceWidth,
    referenceHeight,
    fx,
    fy,
    cx,
    cy,
  } = frame;
  const depth = Buffer.from(frame.millimetersLE, 'base64');
  if (
    ![width, height, step].every((n) => Number.isSafeInteger(n) && n > 0) ||
    depth.length !== 2 * Math.ceil(width / step) * Math.ceil(height / step) ||
    ![fx, fy, referenceWidth, referenceHeight].every(
      (n) => Number.isFinite(n) && n > 0
    )
  ) {
    throw new Error('Inconsistent depth frame');
  }
  const rectify = rectifier(frame);
  let offset = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const z = depth.readUInt16LE(offset) / 1000;
      offset += 2;
      if (z) {
        const [u, v] = rectify(
          ((x + 0.5) * referenceWidth) / width,
          ((y + 0.5) * referenceHeight) / height
        );
        yield [((u - cx) * z) / fx, ((v - cy) * z) / fy, z];
      }
    }
  }
}

/** Index into the original PCM buffer. No interpolation across audio gaps. */
export function audioAt(audio, seconds) {
  const packet = audio.findIndex(
    (part) =>
      seconds >= part.seconds &&
      seconds < part.seconds + part.frames / part.sampleRate
  );
  if (packet < 0) {
    return null;
  }
  const { sampleRate, seconds: start } = audio[packet];
  return { packet, sample: Math.floor((seconds - start) * sampleRate) };
}
