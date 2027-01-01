import { DEFAULT_MICROPHONE_CONSTRAINTS } from './microphone.js';

// Limit retained PCM to about 48 MB even on multi-channel interfaces.
const SAMPLE_LIMIT = 12_000_000;
const SECONDS = 30;

function stopTracks(stream) {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function describeInput(stream, number) {
  const track = stream.getAudioTracks()[0];
  const settings = track.getSettings?.() ?? {};
  const {
    sampleRate,
    channelCount,
    latency,
    echoCancellation,
    noiseSuppression,
    autoGainControl,
  } = settings;
  return {
    stream,
    track,
    label: track.label,
    number,
    settings: {
      sampleRate,
      channelCount,
      latency,
      echoCancellation,
      noiseSuppression,
      autoGainControl,
    },
    events: [],
    channels: [],
  };
}

// Probe only after explicit consent. Chrome lists default and communications
// aliases in addition to the physical devices.
async function discover(media, failures) {
  try {
    const devices = await media.enumerateDevices();
    const ids = devices
      .filter(
        ({ kind, deviceId }) =>
          kind === 'audioinput' &&
          deviceId &&
          !['default', 'communications'].includes(deviceId)
      )
      .map(({ deviceId }) => deviceId);
    return [...new Set(ids)];
  } catch {
    failures.push({ reason: 'enumeration' });
    return [];
  }
}

async function openInputs(media, session) {
  const open = (id) =>
    media.getUserMedia({
      audio: {
        ...DEFAULT_MICROPHONE_CONSTRAINTS,
        channelCount: { ideal: 32 },
        ...(id ? { deviceId: { exact: id } } : {}),
      },
    });
  const probe = await open();
  if (session.closed) {
    stopTracks(probe);
    return;
  }
  session.streams.push(probe);
  const ids = await discover(media, session.failures);
  const current = probe.getAudioTracks()[0].getSettings?.().deviceId;
  if (!ids.length || ids.includes(current)) {
    session.inputs.push(describeInput(probe, ids.indexOf(current) + 1 || 1));
  } else {
    stopTracks(probe);
  }
  for (const [index, id] of ids.entries()) {
    if (id === current) {
      continue;
    }
    if (session.closed) {
      return;
    }
    try {
      const stream = await open(id);
      if (session.closed) {
        stopTracks(stream);
        return;
      }
      session.streams.push(stream);
      session.inputs.push(describeInput(stream, index + 1));
    } catch (error) {
      session.failures.push({ number: index + 1, reason: error.name });
    }
  }
  if (!session.inputs.length && !session.closed) {
    const fallback = await open();
    if (session.closed) {
      stopTracks(fallback);
      return;
    }
    session.streams.push(fallback);
    session.inputs.push(describeInput(fallback, ids.length + 1));
  }
}

function append(channel, frame, samples) {
  if (frame > channel.end) {
    channel.gaps.push([channel.end, frame]);
  }
  channel.end = frame + samples.length;
  channel.chunks.push({ frame, samples });
}

function record(session, data) {
  session.firstFrame ??= data.frame;
  const frame = data.frame - session.firstFrame;
  const count = data.channels.reduce((total, input) => total + input.length, 0);
  if (session.samples + count * data.length > SAMPLE_LIMIT) {
    return false;
  }
  session.samples += count * data.length;
  if (frame < session.frames || frame > session.context.sampleRate * SECONDS) {
    return false;
  }
  session.frames = frame + data.length;
  data.channels.forEach((input, index) => {
    const { channels } = session.inputs[index];
    input.forEach((samples, i) => {
      channels[i] ??= { end: 0, gaps: [], chunks: [] };
      append(channels[i], frame, samples);
    });
  });
  return session.frames < session.context.sampleRate * SECONDS;
}

function result(session) {
  const { frames, firstFrame, failures, inputs, context } = session;
  const files = [];
  const devices = inputs.map(
    ({ number, settings, channels, events, label }) => {
      const tracks = channels.map(({ gaps, chunks, end }, index) => {
        if (end < frames) {
          gaps.push([end, frames]);
        }
        const filename = `mic-${number}-ch-${index + 1}.wav`;
        // Materialize just the requested WAV's PCM and zero-fill missing data.
        files.push({
          filename,
          label,
          pcm() {
            const samples = new Float32Array(frames);
            for (const chunk of chunks) {
              samples.set(chunk.samples, chunk.frame);
            }
            return samples;
          },
        });
        return { filename, gaps };
      });
      return { number, settings, events, tracks };
    }
  );
  const { sampleRate } = context;
  return {
    files,
    metadata: {
      sampleRate,
      frames,
      firstFrame,
      estimatedStartUnixMs: Math.round(
        session.originMs + (firstFrame * 1000) / sampleRate
      ),
      clock:
        'AudioContext, uncorrected device latency; gaps are zero-filled frame ranges [start,end)',
      devices,
      failures,
    },
  };
}

function connect(session, stop, onUpdate, Worklet) {
  const { inputs, context } = session;
  const node = new Worklet(context, 'calibration', {
    numberOfInputs: inputs.length,
    outputChannelCount: [1],
    channelCountMode: 'max',
    channelInterpretation: 'discrete',
  });
  session.node = node;
  session.originMs = Date.now() - 1000 * context.currentTime;
  node.onprocessorerror = () => {
    session.failures.push({ reason: 'processor' });
    stop('ProcessorError');
  };
  node.port.onmessage = ({ data }) => {
    if (!session.closed && !record(session, data)) {
      stop();
    }
  };
  inputs.forEach(({ stream, track, events, number }, index) => {
    for (const event of ['mute', 'unmute', 'ended']) {
      track[`on${event}`] = () => {
        events.push({ event, frame: session.frames });
        onUpdate(session);
      };
    }
    if (track.readyState === 'ended' || track.muted) {
      events.push({ event: track.muted ? 'mute' : 'ended', frame: 0 });
    }
    try {
      const source = context.createMediaStreamSource(stream);
      source.connect(node, 0, index);
      session.sources.push(source);
    } catch {
      session.failures.push({ number, reason: 'connection' });
      stopTracks(stream);
    }
  });
  if (!session.sources.length) {
    throw new Error('No connected microphones');
  }
  node.connect(context.destination);
  onUpdate(session);
}

/** A single cancellable recording. Device labels remain in memory only. */
export function calibrationRecorder(
  { onUpdate, onFinish },
  {
    media = globalThis.navigator?.mediaDevices,
    Context = globalThis.AudioContext ?? globalThis.webkitAudioContext,
    Worklet = globalThis.AudioWorkletNode,
  } = {}
) {
  const session = {
    inputs: [],
    streams: [],
    failures: [],
    sources: [],
    frames: 0,
    samples: 0,
    closed: false,
  };
  function stop(error) {
    if (session.closed) {
      return;
    }
    session.closed = true;
    clearTimeout(session.timeout);
    for (const { track } of session.inputs) {
      track.onmute = null;
      track.onunmute = null;
      track.onended = null;
    }
    session.streams.forEach(stopTracks);
    session.sources.forEach((source) => source.disconnect());
    session.node?.disconnect();
    session.node?.port.close();
    session.context?.close().catch(() => {});
    onFinish(session.frames ? result(session) : null, error);
  }
  async function start() {
    try {
      const context = new Context();
      session.context = context;
      await context.resume();
      await context.audioWorklet.addModule(
        new URL('./calibration-processor.js?inline', import.meta.url)
      );
      if (session.closed) {
        return;
      }
      // Release already-open devices if another permission prompt is ignored.
      session.timeout = setTimeout(() => stop('TimeoutError'), SECONDS * 1000);
      await openInputs(media, session);
      clearTimeout(session.timeout);
      if (!session.closed) {
        session.timeout = setTimeout(stop, SECONDS * 1000);
        connect(session, stop, onUpdate, Worklet);
      }
    } catch (error) {
      stop(error.name);
    }
  }
  return { start, stop };
}
