import { describe, expect, it } from 'test-anywhere';
import { calibrationRecorder } from '../examples/universal-app/src/engine/calibration.js';

function microphone(id) {
  const track = {
    label: 'private label',
    getSettings: () => ({
      deviceId: id,
      groupId: 'private group',
      sampleRate: 44100,
    }),
    stop() {
      this.stopped = true;
    },
  };
  return { track, getTracks: () => [track], getAudioTracks: () => [track] };
}

function setup(media) {
  const state = { connections: [] };
  class Context {
    sampleRate = 48000;
    currentTime = 0;
    audioWorklet = { addModule: async () => {} };
    async resume() {}
    async close() {
      state.closed = true;
    }
    createMediaStreamSource(stream) {
      return {
        connect(node, output, input) {
          state.connections.push([stream, input]);
        },
        disconnect() {},
      };
    }
  }
  class Worklet {
    port = {
      close() {
        state.portClosed = true;
      },
    };
    constructor(context, name, options) {
      state.options = options;
      state.send = (frame, channels) =>
        this.port.onmessage({ data: { frame, length: 2, channels } });
    }
    connect() {}
    disconnect() {}
  }
  const recorder = calibrationRecorder(
    {
      onUpdate() {},
      onFinish(take, error) {
        state.take = take;
        state.error = error;
      },
    },
    { media, Context, Worklet }
  );
  return { state, ...recorder };
}

describe('microphone calibration', () => {
  it('keeps channels discrete on one frame timeline despite missing inputs', async () => {
    const first = microphone('private-a');
    const second = microphone('private-b');
    const calls = [];
    const { state, start, stop } = setup({
      async enumerateDevices() {
        return [
          'default',
          'communications',
          'private-a',
          'private-b',
          'private-b',
          'busy',
        ].map((deviceId) => ({ deviceId, kind: 'audioinput' }));
      },
      async getUserMedia({ audio }) {
        const id = audio.deviceId?.exact;
        calls.push(id);
        if (id === 'busy') {
          throw new Error('private message');
        }
        return id ? second : first;
      },
    });
    await start();
    expect(calls).toEqual([undefined, 'private-b', 'busy']);
    expect(state.options.numberOfInputs).toBe(2);
    expect(state.connections.map(([, input]) => input)).toEqual([0, 1]);
    state.send(200, [
      [
        [1, 2],
        [3, 4],
      ],
      [],
    ]);
    first.track.onended();
    state.send(202, [[], [[5, 6]]]);
    stop();
    const { files, metadata } = state.take;
    expect(files.map((file) => Array.from(file.pcm()))).toEqual([
      [1, 2, 0, 0],
      [3, 4, 0, 0],
      [0, 0, 5, 6],
    ]);
    expect(metadata.sampleRate).toBe(48000);
    expect(metadata.firstFrame).toBe(200);
    expect(metadata.frames).toBe(4);
    expect(metadata.devices[0].events).toEqual([{ event: 'ended', frame: 2 }]);
    expect(metadata.devices[1].tracks[0].gaps).toEqual([[0, 2]]);
    expect(metadata.failures.length).toBe(1);
    expect(JSON.stringify(metadata).includes('private')).toBe(false);
    expect(
      first.track.stopped &&
        second.track.stopped &&
        state.portClosed &&
        state.closed
    ).toBe(true);
  });
  it('keeps the default stream when device enumeration is unavailable', async () => {
    const { state, start, stop } = setup({
      getUserMedia: async () => microphone('default'),
    });
    await start();
    state.send(0, [[[0, 1]]]);
    stop();
    expect(state.take.files.length).toBe(1);
    expect(state.take.metadata.failures[0].reason).toBe('enumeration');
  });
  it('releases late permission grants after cancellation', async () => {
    const stream = microphone('default');
    const { state, start, stop } = setup({
      async getUserMedia() {
        stop();
        return stream;
      },
    });
    await start();
    expect(stream.track.stopped).toBe(true);
    expect(state.closed).toBe(true);
    expect(state.take).toBe(null);
  });
  it('closes the context on denied permission without a recording', async () => {
    const { state, start } = setup({
      async getUserMedia() {
        throw Object.assign(new Error(), { name: 'NotAllowedError' });
      },
    });
    await start();
    expect(state.error).toBe('NotAllowedError');
    expect(state.closed).toBe(true);
    expect(state.take).toBe(null);
  });
});
