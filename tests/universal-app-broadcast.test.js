import { describe, it, expect } from 'test-anywhere';
import { WorkletPlayer } from '../examples/universal-app/src/engine/worklet-player.js';
import {
  drawSource,
  layoutBoxes,
  recordScene,
} from '../examples/universal-app/src/engine/broadcast.js';

function fixture() {
  const links = new Set();
  let sink;
  const source = {
    connect: (target) => {
      sink = target;
    },
    start() {},
    port: {},
  };
  const output = {
    connect: (n) => links.add(n),
    disconnect: (n) => links.delete(n),
  };
  const track = () => ({
    stopped: false,
    stop() {
      this.stopped = true;
    },
  });
  const audio = track(),
    video = track();
  const capture = {
    stream: { getAudioTracks: () => [audio], getTracks: () => [audio] },
  };
  const context = {
    state: 'running',
    currentTime: 0,
    destination: {},
    createGain: () => output,
    createMediaStreamDestination: () => capture,
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource: () => source,
    audioWorklet: { addModule() {} },
    addEventListener(name, fn) {
      this.watch = fn;
    },
    removeEventListener() {
      this.watch = null;
    },
  };
  const canvas = {
    captureStream(fps) {
      return {
        fps,
        getVideoTracks: () => [video],
        addTrack(t) {
          this.audio = t;
        },
      };
    },
  };
  class Recorder {
    static isTypeSupported(type) {
      return type === 'video/webm';
    }
    constructor(stream, { mimeType }) {
      expect(stream.audio).toBe(audio);
      expect(stream.fps).toBe(24);
      this.mimeType = mimeType;
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new globalThis.Blob(['a']) });
      this.ondataavailable({ data: new globalThis.Blob(['b']) });
      this.onstop();
    }
  }
  return {
    links,
    sink: () => sink,
    source,
    output,
    context,
    canvas,
    capture,
    Recorder,
    audio,
    video,
  };
}

describe('broadcast composition and recording', () => {
  it('places two slots beside or below the stage and supports an empty stage', () => {
    expect(layoutBoxes(800, 400, 'start', 2, 0.25)).toEqual([
      [200, 0, 600, 400],
      [0, 0, 200, 200],
      [0, 200, 200, 200],
    ]);
    expect(layoutBoxes(400, 800, 'end', 2, 0.25)).toEqual([
      [0, 0, 400, 600],
      [0, 600, 200, 200],
      [200, 600, 200, 200],
    ]);
    expect(layoutBoxes(800, 400, 'inset', 0, 0.25)).toEqual([[0, 0, 800, 400]]);
    expect(layoutBoxes(400, 800, 'inset', 2, 0.25)).toEqual([
      [0, 0, 400, 800],
      [288, 688, 100, 100],
      [176, 688, 100, 100],
    ]);
  });
  it('fits the whole head, crops camera edges and skips unready video', () => {
    const calls = [];
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      clip() {},
      rect() {},
      drawImage(source, ...args) {
        calls.push(args);
      },
    };
    const source = { width: 200, height: 100 };
    const box = [0, 0, 80, 80];
    drawSource(ctx, source, box);
    drawSource(ctx, source, box, true);
    drawSource(ctx, { ...source, readyState: 0 }, box, true);
    expect(calls).toEqual([
      [0, 20, 80, 40],
      [-40, 0, 160, 80],
    ]);
  });
  for (const worklet of [true, false]) {
    it(`records the playback bus without interrupting ${worklet ? 'worklet' : 'buffer'} playback`, async () => {
      const f = fixture();
      const player = new WorkletPlayer({
        worklet,
        createContext: () => f.context,
        createNode: () => f.source,
        isolated: () => false,
      });
      await player.unlock();
      if (!worklet) {
        player.push(0, new Float32Array(20));
      }
      expect(f.sink()).toBe(f.output);
      let clip;
      const stop = recordScene(
        f.canvas,
        player,
        24,
        (blob, failed) => {
          expect(failed).toBe(false);
          clip = blob;
        },
        f.Recorder
      );
      expect(f.links.has(f.capture)).toBe(true);
      stop();
      stop();
      expect(await clip.text()).toBe('ab');
      expect(clip.type).toBe('video/webm');
      expect([...f.links]).toEqual([f.context.destination]);
      expect(f.audio.stopped && f.video.stopped).toBe(true);
    });
  }
  it('disconnects both tracks when encoder initialization fails', () => {
    const f = fixture();
    class Broken extends f.Recorder {
      start() {
        throw new Error('unsupported');
      }
    }
    expect(() => recordScene(f.canvas, f, 24, () => {}, Broken)).toThrow();
    expect(f.links.size).toBe(0);
    expect(f.audio.stopped && f.video.stopped).toBe(true);
  });
  it('flags a partial clip and stops video if the audio context closes', () => {
    const f = fixture();
    let partial = false;
    recordScene(
      f.canvas,
      f,
      24,
      (blob, failed) => {
        partial = failed && blob.size > 0;
      },
      f.Recorder
    );
    f.context.state = 'closed';
    f.context.watch();
    expect(partial).toBe(true);
    expect(f.video.stopped).toBe(true);
  });
});
