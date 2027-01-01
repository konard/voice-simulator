/** Local canvas and playback capture. No microphone or network is involved. */
export function recordScene(
  canvas,
  player,
  fps,
  done,
  Recorder = globalThis.MediaRecorder
) {
  const { context, output } = player;
  const destination = context.createMediaStreamDestination();
  let stream;
  let recorder;
  let failed = false;
  function stop() {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  }
  function watch() {
    // Playback recovery closes the context and cuts its audio track.
    if (context.state === 'closed') {
      failed = true;
      stop();
    }
  }
  function release() {
    context.removeEventListener('statechange', watch);
    for (const track of stream?.getVideoTracks() ?? []) {
      track.stop();
    }
    for (const track of destination.stream.getTracks()) {
      track.stop();
    }
    output.disconnect(destination);
  }
  output.connect(destination);
  try {
    stream = canvas.captureStream(fps);
    stream.addTrack(destination.stream.getAudioTracks()[0]);
    const mimeType = [
      'video/mp4',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ].find((type) => Recorder.isTypeSupported?.(type));
    recorder = new Recorder(stream, mimeType ? { mimeType } : {});
    const chunks = [];
    recorder.ondataavailable = ({ data }) => {
      if (data.size) {
        chunks.push(data);
      }
    };
    recorder.onerror = () => {
      failed = true;
    };
    recorder.onstop = () => {
      release();
      const type = (
        recorder.mimeType ||
        chunks[0]?.type ||
        mimeType ||
        'video/webm'
      ).split(';')[0];
      done(
        chunks.length ? new Blob(chunks, { type }) : null,
        failed || !chunks.length
      );
    };
    context.addEventListener('statechange', watch);
    recorder.start(1000);
    return stop;
  } catch (error) {
    release();
    throw error;
  }
}

/** Return the stage and zero to two camera rectangles in output pixels. */
export function layoutBoxes(width, height, layout, count, share) {
  const stage = [0, 0, width, height];
  if (!count) {
    return [stage];
  }
  const portrait = height > width;
  if (layout === 'inset') {
    const size = Math.min(width, height) * share;
    const gap = Math.min(width, height) * 0.03;
    return [
      stage,
      ...Array.from({ length: count }, (_, i) => [
        width - gap - size - i * (size + gap),
        height - gap - size,
        size,
        size,
      ]),
    ];
  }
  const lead = layout === 'start';
  const span = (portrait ? height : width) * share;
  const slice = (portrait ? width : height) / count;
  const start = lead ? 0 : (portrait ? height : width) - span;
  return [
    portrait
      ? [0, lead ? span : 0, width, height - span]
      : [lead ? span : 0, 0, width - span, height],
    ...Array.from({ length: count }, (_, i) =>
      portrait
        ? [i * slice, start, slice, span]
        : [start, i * slice, span, slice]
    ),
  ];
}

export function drawSource(ctx, source, [x, y, w, h], cover = false) {
  const sw = source?.videoWidth ?? source?.width;
  const sh = source?.videoHeight ?? source?.height;
  if (!sw || !sh || source.readyState < 2) {
    return;
  }
  const scale = (cover ? Math.max : Math.min)(w / sw, h / sh);
  const width = sw * scale;
  const height = sh * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(
    source,
    x + (w - width) / 2,
    y + (h - height) / 2,
    width,
    height
  );
  ctx.restore();
}

/** Draw the actual device-rate audio, including fades and replay. */
export function drawSignal(ctx, meter, mode, [x, y, w, h], color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, w / 400);
  if (mode === 'spectrum') {
    if (!meter) {
      return;
    }
    meter.node.getByteFrequencyData(meter.data);
    const n = 64;
    for (let i = 0; i < n; i++) {
      const level =
        meter.data[Math.round((i / (n - 1)) ** 2 * (meter.data.length - 1))] /
        255;
      ctx.fillRect(x + (w * i) / n, y + h, (w / n) * 0.76, -level * h);
    }
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x, y + h / 2);
  if (meter) {
    meter.node.getByteTimeDomainData(meter.data);
    meter.data.forEach((v, i) =>
      ctx.lineTo(x + (w * i) / (meter.data.length - 1), y + (h * v) / 256)
    );
  } else {
    ctx.lineTo(x + w, y + h / 2);
  }
  ctx.stroke();
}

export function attachMeter(output) {
  const node = output.context.createAnalyser();
  node.fftSize = 2048;
  output.connect(node);
  return {
    node,
    data: new Uint8Array(node.frequencyBinCount),
    release: () => output.disconnect(node),
  };
}
