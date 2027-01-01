/**
 * Unlicense. Start npm run example:web:dev, then run
 * node experiments/issue-232-capture.mjs [http://localhost:5173].
 *
 * Both exports run in the Vite page. In Playwright MCP,
 * navigate to the Vite server's /package.json (an inert, same-origin page)
 * and import this file via /@fs/<absolute path> in the page. No permission grants are needed.
 */
export async function checkMicrophones() {
  const { calibrationRecorder } = await import('/src/engine/calibration.js');
  const tones = [300, 500, 700, 900];
  const synth = new globalThis.AudioContext();
  const tracks = [];
  const media = {
    enumerateDevices: () =>
      ['a', 'b'].map((deviceId) => ({ kind: 'audioinput', deviceId })),
    getUserMedia({ audio }) {
      const offset = audio.deviceId?.exact === 'b' ? 2 : 0;
      const output = synth.createMediaStreamDestination();
      const stereo = synth.createChannelMerger(2);
      stereo.connect(output);
      for (let channel = 0; channel < 2; channel++) {
        const oscillator = synth.createOscillator();
        oscillator.frequency.value = tones[offset + channel];
        oscillator.connect(stereo, 0, channel);
        oscillator.start();
      }
      tracks.push(...output.stream.getTracks());
      return output.stream;
    },
  };
  function project(pcm, rate, hz) {
    const tail = pcm.subarray(-Math.floor(rate / 2));
    let sine = 0,
      cosine = 0;
    for (let i = 0; i < tail.length; i++) {
      const phase = (2 * Math.PI * i * hz) / rate;
      sine += tail[i] * Math.sin(phase);
      cosine += tail[i] * Math.cos(phase);
    }
    return (2 * Math.hypot(sine, cosine)) / tail.length;
  }
  let session, take, error;
  const recorder = calibrationRecorder(
    {
      onUpdate: (state) => {
        session = state;
      },
      onFinish: (result, reason) => {
        take = result;
        error = reason;
      },
    },
    { media }
  );
  try {
    await synth.resume();
    await recorder.start();
    const deadline = Date.now() + 10000;
    while (
      session &&
      !session.closed &&
      session.frames < 0.8 * session.context.sampleRate
    ) {
      if (Date.now() > deadline) {
        throw new Error('Calibration did not receive PCM');
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    recorder.stop();
    if (error || !take) {
      throw new Error(error || 'No calibration take');
    }
    const { frames, sampleRate, devices, failures } = take.metadata;
    const incomplete = devices.some(
      (d) =>
        d.events.length ||
        d.tracks.length !== 2 ||
        d.tracks.some((t) => t.gaps.length)
    );
    if (
      failures.length ||
      devices.length !== 2 ||
      incomplete ||
      take.files.length !== 4
    ) {
      throw new Error(
        `Incomplete capture: ${JSON.stringify({ failures, devices })}`
      );
    }
    if (tracks.some((track) => track.readyState !== 'ended')) {
      throw new Error('Microphone left open');
    }
    const amplitudes = take.files.map(({ filename, pcm }, index) => {
      const samples = pcm();
      const row = tones.map((hz) => project(samples, sampleRate, hz));
      if (
        samples.length !== frames ||
        row.some((a, i) => !(Math.abs(a - Number(i === index)) < 0.05))
      ) {
        throw new Error(`${filename} channel mismatch: ${row}`);
      }
      return row.map((n) => Number(n.toFixed(4)));
    });
    return { frames, sampleRate, tones, amplitudes };
  } finally {
    recorder.stop();
    tracks.forEach((track) => track.stop());
    await synth.close();
  }
}

async function mountPoint() {
  const { document } = globalThis;
  // Use the same React instance as Broadcast, including Vite's cache key.
  const main = await (await fetch('/src/main.js')).text();
  const imports = [...main.matchAll(/from\s*["']([^"']+)["']/g)].map(
    (m) => m[1]
  );
  const dependency = (name) =>
    import(
      /* @vite-ignore */ imports.find((path) => path.includes(`/${name}.js`))
    );
  const { default: React } = await dependency('react');
  const { default: client } = await dependency('react-dom_client');
  const { Broadcast } = await import('/src/components/Broadcast.js');
  const host = document.body.appendChild(document.createElement('div'));
  const root = client.createRoot(host);
  return { root, host, React, Broadcast };
}

function cameraInputs() {
  const { document } = globalThis;
  const tracks = [],
    timers = [];
  const colors = [
    [223, 32, 63],
    [32, 223, 90],
  ];
  const media = {
    enumerateDevices: () => [],
    getUserMedia({ video, audio }) {
      if (audio !== false) {
        throw new Error('Unexpected microphone request');
      }
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = video.facingMode === 'user' ? '#df203f' : '#20df5a';
      const stream = canvas.captureStream(10);
      const draw = () => ctx.fillRect(0, 0, 160, 120);
      draw();
      timers.push(globalThis.setInterval(draw, 100));
      tracks.push(stream.getVideoTracks()[0]);
      return stream;
    },
  };
  return { media, tracks, timers, colors };
}

export async function checkBroadcast() {
  const { document, navigator, open } = globalThis;
  const { root, host, React, Broadcast } = await mountPoint();
  const { media, tracks, timers, colors } = cameraInputs();
  let popup;
  const context = new globalThis.AudioContext();
  const player = {
    context,
    output: context.createGain(),
    unlock: () => context.resume(),
  };
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  async function until(message, read) {
    const deadline = Date.now() + 10000;
    for (;;) {
      const error = host.querySelector('[role=alert]');
      if (error) {
        throw new Error(error.textContent);
      }
      const value = read();
      if (value) {
        return value;
      }
      if (Date.now() > deadline) {
        throw new Error(`Timed out: ${message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  const find = (selector, text) =>
    [...host.querySelectorAll(selector)].find(
      (el) => el.firstChild?.textContent === text
    );
  async function choose(name, value) {
    const label = await until(name, () => find('label', name));
    const field = label.querySelector('select');
    field.value = value;
    field.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
  }
  function pixels(canvas, w, h, tolerance = 0) {
    if (canvas?.width !== w || canvas.height !== h) {
      return null;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rgb = [0.25, 0.75].map((t) => {
      const [x, y] = w > h ? [0.84, t] : [t, 0.84];
      return [...ctx.getImageData(w * x, h * y, 1, 1).data.slice(0, 3)];
    });
    return rgb.every((row, i) =>
      row.every((v, j) => Math.abs(v - colors[i][j]) <= tolerance)
    )
      ? rgb
      : null;
  }
  async function checkViews(width, height) {
    const stage = await until('stage colors', () =>
      pixels(host.querySelector('canvas'), width, height)
    );
    const clean = await until('clean window colors', () =>
      pixels(popup?.document.querySelector('canvas'), width, height)
    );
    return { width, height, stage, clean };
  }
  try {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: media,
    });
    globalThis.open = (...args) => (popup = open.apply(globalThis, args));
    root.render(
      React.createElement(Broadcast, {
        locale: 'en',
        engineRef: { current: { player } },
        viewerRef: { current: null },
      })
    );
    const summary = await until('broadcast panel', () =>
      host.querySelector('summary')
    );
    summary.click();
    await choose('Frames per second', '15');
    await choose('Camera slots', '2');
    await choose('Camera position', 'end');
    await choose('Camera 1', 'user');
    await choose('Camera 2', 'environment');
    find('button', 'Open clean window').click();
    const landscape = await checkViews(1280, 720);
    await choose('Frame', '9:16');
    const portrait = await checkViews(720, 1280);
    find('button', 'Record video').click();
    const stop = await until('recorder start', () =>
      find('button', 'Stop recording')
    );
    const end = context.currentTime + 0.8;
    await until('recording interval', () => context.currentTime >= end);
    stop.click();
    const video = await until('recording URL', () =>
      host.querySelector('video[src]')
    );
    video.muted = true;
    await video.play();
    await until(
      'decoded portrait frame',
      () => video.currentTime >= 0.2 && video.readyState >= 2
    );
    const frame = document.createElement('canvas');
    frame.width = video.videoWidth;
    frame.height = video.videoHeight;
    frame.getContext('2d').drawImage(video, 0, 0);
    const decoded = pixels(frame, 720, 1280, 12);
    if (!decoded) {
      throw new Error('Incorrect encoded frame size or camera colors');
    }
    await choose('Camera slots', '1');
    await until(
      'second camera release',
      () => tracks[1]?.readyState === 'ended'
    );
    if (tracks.length !== 2 || tracks[0].readyState !== 'live') {
      throw new Error('Incorrect camera release');
    }
    summary.click();
    await until(
      'panel cleanup',
      () => tracks[0].readyState === 'ended' && popup.closed
    );
    return { landscape, portrait, decoded };
  } finally {
    root.unmount();
    popup?.close();
    globalThis.open = open;
    if (original) {
      Object.defineProperty(navigator, 'mediaDevices', original);
    } else {
      delete navigator.mediaDevices;
    }
    timers.forEach((timer) => globalThis.clearInterval(timer));
    tracks.forEach((track) => track.stop());
    host.remove();
    await context.close();
  }
}

async function run() {
  const url = new globalThis.URL(
    '/package.json',
    process.argv[2] ?? 'http://localhost:5173'
  );
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.protocol !== 'http:'
  ) {
    throw new Error('Expected a local HTTP Vite server');
  }
  const moduleName = 'playwright';
  const { chromium } = await import(/* @vite-ignore */ moduleName);
  const browser = await chromium.launch({
    executablePath: process.env.COPY_CHROMIUM,
  });
  try {
    const page = await browser.newPage();
    await page.goto(url.href);
    const path = process
      .getBuiltinModule('node:url')
      .fileURLToPath(import.meta.url);
    for (const name of ['checkMicrophones', 'checkBroadcast']) {
      const result = await page.evaluate(
        async ({ path, name }) => {
          const checks = await import(/* @vite-ignore */ path);
          return checks[name]();
        },
        { path: `/@fs/${path.replaceAll('\\', '/')}`, name }
      );
      console.log(name, JSON.stringify(result));
    }
  } finally {
    await browser.close();
  }
}

if (
  typeof process !== 'undefined' &&
  process.argv?.[1] ===
    process.getBuiltinModule('node:url').fileURLToPath(import.meta.url)
) {
  await run();
}
