/** Run after build:wasm and example:web:build. No external services. Unlicense. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { strings } from '../examples/universal-app/src/i18n.js';
import { TIER_KEY } from '../examples/universal-app/src/engine/benchmark-cache.js';
import { playwrightChromium } from '../scripts/check-app-copy.mjs';
import { createStaticServer } from '../scripts/example-app-static.mjs';
import { withVoiceServer } from '../tests/helpers/voice-server.js';

for (const engine of ['auto', 'js']) {
  const expected = engine === 'auto' ? 'rust' : 'js';
  const cli = JSON.parse(
    execFileSync(process.execPath, [
      'bin/voice-simulator.js',
      'benchmark',
      '--tier',
      'telephone',
      '--seconds',
      '0.15',
      '--repeats',
      '1',
      '--json',
      ...(engine === 'js' ? ['--engine', 'js'] : []),
    ])
  );
  assert.equal(cli.engine, expected);
  assert.ok(cli.load > 0);
  await withVoiceServer(engine === 'auto' ? {} : { engine }, async (base) => {
    const tiers = await fetch(`${base}/api/tiers`).then((r) => r.json());
    assert.equal(tiers.engine, expected);
    const response = await fetch(
      `${base}/api/synthesize?text=Hello&tier=telephone&seed=1`
    );
    assert.equal(response.status, 200);
    const wav = Buffer.from(await response.arrayBuffer());
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.ok(wav.length > 44);
    console.log({ cli, server: tiers.engine, bytes: wav.length });
  });
}

function observe(key) {
  globalThis.localStorage.setItem(key, 'telephone');
  const report = (globalThis.probe = { tasks: [], ticks: 0, audio: 0 });
  new globalThis.PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      report.tasks.push([entry.startTime, entry.duration]);
    }
  }).observe({ type: 'longtask' });
  globalThis.Worker = class extends globalThis.Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', ({ data }) => {
        if (data.type === 'benchmark' && !data.gpu) {
          report.to = globalThis.performance.now();
          report.cpuSeconds = data.cpuSeconds;
          report.longestSlice = data.longestSlice;
          report.measured = data.engine?.name;
        } else if (data.type === 'start' && data.engine) {
          report.engine = data.engine;
          report.reason = data.fallbackReason;
        } else if (
          data.type === 'chunk' &&
          data.samples?.some((x) => Math.abs(x) > 0.001)
        ) {
          report.audio++;
        }
      });
    }
    postMessage(data, ...args) {
      if (data.type === 'benchmark') {
        report.from = globalThis.performance.now();
        const pulse = () => {
          if (!report.to) {
            report.ticks++;
            globalThis.requestAnimationFrame(pulse);
          }
        };
        globalThis.requestAnimationFrame(pulse);
      }
      super.postMessage(data, ...args);
    }
  };
}

async function render(browser, url, block) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.addInitScript(observe, TIER_KEY);
    const requests = new Set();
    context.on('request', (request) => {
      const path = new globalThis.URL(request.url()).pathname;
      if (path.endsWith('.wasm')) {
        requests.add(path);
      }
    });
    let blocked = 0;
    if (block) {
      await context.route('**/*.wasm*', (route) => {
        blocked++;
        return route.abort();
      });
    }
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => globalThis.probe?.to);
    const silent = await page.evaluate(() => globalThis.probe.audio === 0);
    await page.locator('#speech-text').fill('Hello.');
    await page
      .locator('form.speak-panel')
      .getByRole('button', { name: strings('en').speak, exact: true })
      .click();
    await page.waitForFunction(() => globalThis.probe.audio > 0);
    const { from, to, tasks, ...report } = await page.evaluate(
      () => globalThis.probe
    );
    const longestTaskMs = Math.max(
      0,
      ...tasks.filter(([t]) => t >= from && t < to).map(([, ms]) => ms)
    );
    console.log({ blocked, silent, longestTaskMs, ...report });
    assert.equal(requests.size, 1, `Unexpected Wasm assets: ${[...requests]}`);
    assert.match([...requests][0], /\/voice-simulator-[\w-]+\.wasm$/);
    assert.equal(silent, true);
    assert.equal(Boolean(blocked), block);
    assert.equal(report.engine, block ? 'js' : 'rust');
    assert.equal(report.measured, report.engine);
    assert.ok(
      report.ticks > 0 &&
        report.cpuSeconds >= report.longestSlice &&
        report.longestSlice > 0
    );
    assert.equal(Boolean(report.reason), block);
    assert.equal(longestTaskMs, 0);
  } finally {
    await context.close();
  }
}

const available = await playwrightChromium();
assert.ok(available, 'Install Playwright Chromium');
const browser = await available.chromium.launch({
  executablePath: available.path,
});
try {
  const server = await createStaticServer('examples/universal-app/dist');
  try {
    for (const block of [false, true]) {
      await render(browser, server.url, block);
    }
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
