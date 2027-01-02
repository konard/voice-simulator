#!/usr/bin/env node
/** Exercise the built app with synthetic microphone input on Chromium. Unlicense. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { synthesize } from '../src/synthesize.js';
import { HEAD_PARAMETERS, randomHeadConfig } from '../src/head-config.js';
import { encodeWav } from '../src/audio/wav.js';
import {
  DEFAULT_LAYOUT,
  WORKSPACE_LABELS,
} from '../examples/universal-app/src/components/workspace-settings.js';
import { strings } from '../examples/universal-app/src/i18n.js';
import { copyFixture } from '../tests/helpers/copy-app-fixture.js';
import { createStaticServer } from './example-app-static.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const RATE = 48000; // Chromium reads fake capture as 48 kHz mono WAV.
const SECONDS = 20;
const RECORDING_MS = SECONDS * 1000;
const t = strings('en');

export async function playwrightChromium() {
  try {
    const { chromium } = await import('playwright');
    const path = process.env.COPY_CHROMIUM ?? chromium.executablePath();
    return existsSync(path) ? { chromium, path } : null;
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') {
      throw error;
    }
    return null;
  }
}

function build() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, ['run', 'example:web:build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    throw result.error;
  }
  assert.equal(result.status, 0, 'Example app build failed');
}

function observeTasks(diagnostics) {
  const spans = [];
  const observer = new globalThis.PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) {
      spans.push({ startTime, duration });
    }
  });
  observer.observe({ type: 'longtask' });
  const frames = [];
  if (
    diagnostics &&
    globalThis.PerformanceObserver.supportedEntryTypes.includes(
      'long-animation-frame'
    )
  ) {
    const animation = new globalThis.PerformanceObserver((list) => {
      for (const frame of list.getEntries()) {
        if (frame.duration > 100) {
          frames.push(frame.toJSON());
        }
      }
    });
    animation.observe({ type: 'long-animation-frame' });
  }
  globalThis.copyTaskWindow = {
    start: () => globalThis.performance.now(),
    tasks: (from) =>
      spans
        .filter(({ startTime }) => startTime >= from)
        .map(({ startTime, duration }) => ({
          after: Math.round(startTime - from),
          duration,
        })),
    frames: (from) =>
      frames
        .filter(({ startTime }) => startTime >= from)
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 8)
        .map(({ startTime, duration, scripts }) => ({
          after: Math.round(startTime - from),
          duration,
          scripts: scripts
            .filter((script) => script.duration >= 10)
            .map((script) => ({
              name: script.sourceFunctionName,
              source: script.sourceURL.split('/').pop().slice(-64),
              position: script.sourceCharPosition,
              invoker: script.invoker,
              duration: script.duration,
            })),
        })),
    longest(from, to) {
      return Math.max(
        0,
        ...[...spans, ...observer.takeRecords()]
          .filter(({ startTime }) => startTime >= from && startTime <= to)
          .map(({ duration }) => duration)
      );
    },
  };
}

// Compare the first painted colors with the settled colors. Background
// transitions can leave light active text on a light background for most
// of a short syllable. Use a clone so the live transcript can keep moving.
async function checkHighlightColors(panel) {
  const syllable = panel.locator('.spoken-text [data-syllable]').first();
  const colors = await syllable.evaluate((span) => {
    const probe = span.cloneNode(true);
    probe.className = 'word-current';
    span.after(probe);
    try {
      const read = () => {
        const style = globalThis.getComputedStyle(probe);
        return [style.color, style.backgroundColor];
      };
      const inactive = read();
      probe.classList.add('syllable-current');
      const first = read();
      for (const animation of probe.getAnimations()) {
        animation.finish();
      }
      const active = read();
      probe.classList.remove('syllable-current');
      return { inactive, first, active, last: read() };
    } finally {
      probe.remove();
    }
  });
  assert.notDeepEqual(colors.active, colors.inactive);
  assert.deepEqual(colors.first, colors.active);
  assert.deepEqual(colors.last, colors.inactive);
}

async function checkWavOptIn(page) {
  const box = page.getByLabel(t.includeHead);
  const replay = page.getByRole('button', { name: t.replay, exact: true });
  const speak = async (text) => {
    await page.locator('#speech-text').fill(text);
    await page.locator('#workspace-speak button[type=submit]').click();
    await replay.waitFor();
  };
  await page.selectOption('#speech-tier', 'telephone');
  await speak('One.');
  await page.selectOption('#audio-export', 'wav-24');
  await box.check();
  await page.selectOption('#speech-preset', 'californiaGirl');
  await speak('Two.');
  assert.equal(await box.isChecked(), false);
  assert.equal(await page.inputValue('#audio-export'), 'wav-24');
}

async function checkWaveformSelection(page) {
  const seed = '232';
  const preset = 'californiaBoy';
  const text = 'Hello there.';
  const { samples, sampleRate } = synthesize(text, {
    lang: 'en',
    accent: 'en-US',
    tier: 'wideband',
    seed,
    physics: 'continuous',
    head: randomHeadConfig(seed, { preset }),
    engine: 'js',
  });
  const labels = t.headRecovery;
  await page.getByText(labels.title, { exact: true }).first().click();
  const file = page.getByLabel(labels.title, { exact: true });
  const group = file.locator('..');
  await group.getByLabel(t.copyConsent).check();
  await group.getByText(labels.recipe, { exact: true }).click();
  await group.getByLabel(t.seed, { exact: true }).fill(seed);
  const wav = {
    name: 'untagged.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(encodeWav(samples, sampleRate)),
  };
  const verifyRecovery = async (input, expected) => {
    await file.setInputFiles(input);
    const status = group.getByRole('status');
    await status.filter({ hasText: /\S/, hasNotText: labels.busy }).waitFor();
    const message = await status.innerText();
    assert.ok(
      message.includes(expected),
      `Expected "${expected}", received "${message}"`
    );
  };
  await group.getByLabel(labels.presetOnly).check();
  await verifyRecovery(wav, labels.template);
  assert.equal(await page.locator('#speech-preset').inputValue(), preset);
  assert.equal(await page.locator('#head-seed').inputValue(), seed);
  await page.selectOption('#speech-preset', 'californiaGirl');
  await group.getByLabel(labels.transcript).fill(text);
  await verifyRecovery(
    {
      ...wav,
      buffer: Buffer.from(encodeWav(samples, sampleRate, { bitDepth: 24 })),
    },
    labels.waveform
  );
  assert.equal(await page.locator('#head-preset').inputValue(), preset);
  assert.equal(await page.locator('#speech-preset').inputValue(), preset);
  assert.equal(await page.locator('#head-seed').inputValue(), seed);
}

// Exercise the installed React adapter outside the timed capture. A valid
// navigation document alone does not guarantee that the buttons emit actions.
export async function checkWorkspace(page) {
  const labels = WORKSPACE_LABELS.en;
  const voice = page.locator('#speech-preset');
  const editor = page.locator('#head-preset');
  const initial = await voice.inputValue();
  await voice.selectOption('californiaGirl');
  assert.equal(await editor.inputValue(), 'californiaGirl');
  await checkWaveformSelection(page);
  await checkWavOptIn(page);
  await editor.selectOption(initial);
  assert.equal(await voice.inputValue(), initial);
  const nav = page.getByRole('navigation', { name: labels.navigation });
  const button = (root, name) =>
    root.getByRole('button', { name, exact: true });
  for (const id of DEFAULT_LAYOUT.order) {
    await button(nav, labels[id]).click();
    assert.equal(
      await page.locator(':focus').getAttribute('id'),
      `workspace-${id}`
    );
  }
  const dialog = page.getByRole('dialog', { name: labels.settings });
  await button(nav, labels.settings).click();
  await dialog.getByLabel(labels.compact).check();
  await dialog.getByLabel(labels.right).check();
  for (let i = DEFAULT_LAYOUT.order.indexOf('face'); i > 0; i--) {
    await button(dialog, `${labels.up} · ${labels.face}`).click();
  }
  await button(dialog, labels.close).click();
  await page.reload();
  await page.locator('.studio.compact .workspace.right').waitFor();
  for (const width of [1366, 768, 320]) {
    await page.setViewportSize({ width, height: 810 });
    const first = nav.getByRole('button').first();
    assert.equal(await first.innerText(), labels.face);
    await first.click();
    assert.equal(
      await page.locator(':focus').getAttribute('id'),
      'workspace-face'
    );
    const scrollWidth = await page
      .locator('html')
      .evaluate((root) => root.scrollWidth);
    assert.ok(
      scrollWidth <= width,
      `Workspace width ${scrollWidth} exceeds ${width}px`
    );
  }
  await button(nav, labels.settings).click();
  await button(dialog, labels.reset).click();
  await button(dialog, labels.close).click();
  assert.equal(await nav.getByRole('button').first().innerText(), labels.speak);
  assert.equal(
    await page.locator('.studio.compact, .workspace.right').count(),
    0
  );
}

async function checkRate(browser, url, rate, screenshot) {
  const context = await browser.newContext({
    locale: 'en-US',
    colorScheme: 'light',
    viewport: { width: 1080, height: 980 },
  });
  try {
    const diagnostics = process.env.COPY_DIAGNOSTICS === '1';
    await context.addInitScript(observeTasks, diagnostics);
    const page = await context.newPage();
    page.on('pageerror', (error) =>
      console.error(`Chromium: ${error.message}`)
    );
    await page.goto(`${url}?seed=copy-preview`, { waitUntil: 'networkidle' });
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 720 });
    const meterFits = await page
      .locator('#copy-stability')
      .evaluate(
        (meter) =>
          meter.offsetWidth <= meter.parentElement.clientWidth &&
          meter.ownerDocument.documentElement.scrollWidth <=
            meter.ownerDocument.defaultView.innerWidth
      );
    assert.ok(meterFits, 'Live copy indicators must fit a 320 px screen');
    await page.setViewportSize(desktop);
    const panel = page.locator('section[aria-labelledby="copy-title"]');
    const start = panel.getByRole('button', { name: t.copyStart });
    const live = panel.getByRole('status');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await start.scrollIntoViewIfNeeded();

    const requests = [];
    const recordRequest = (request) => {
      const url = request.url();
      if (/^https?:/.test(url)) {
        requests.push(url);
      }
    };
    context.on('request', recordRequest);

    const profile = process.env.COPY_PROFILE;
    if (profile) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
    }
    const from = await page.evaluate(() => globalThis.copyTaskWindow.start());
    await start.click();
    const remaining = await page.evaluate(
      ({ from, limit }) =>
        Math.max(1, limit - (globalThis.copyTaskWindow.start() - from)),
      { from, limit: RECORDING_MS }
    );
    const stable = await panel
      .getByText(t.copyStates.stable, { exact: false })
      .waitFor({ state: 'visible', timeout: remaining })
      .then(
        () => true,
        (error) => {
          if (error.name !== 'TimeoutError') {
            throw error;
          }
          return false;
        }
      );
    const { elapsed, longest } = await page.evaluate((from) => {
      const to = globalThis.performance.now();
      return {
        elapsed: to - from,
        longest: globalThis.copyTaskWindow.longest(from, to),
      };
    }, from);
    if (profile) {
      const capture = await cdp.send('Profiler.stop');
      await writeFile(
        `${profile}-${rate}.cpuprofile`,
        JSON.stringify(capture.profile)
      );
    }
    const status = await live.textContent();
    const result = { rate, stable, elapsed, longest, requests, status };
    console.log(
      `CPU ×${rate}: ${status} ${(elapsed / 1000).toFixed(2)} s, longest main-thread task ${longest} ms, ${requests.length} network requests.`
    );
    for (const request of requests) {
      console.log(`  ${request}`);
    }
    if (diagnostics) {
      console.dir(
        await page.evaluate(
          (from) => ({
            tasks: globalThis.copyTaskWindow.tasks(from),
            frames: globalThis.copyTaskWindow.frames(from),
            progress: globalThis.document
              .querySelector('#copy-progress')
              .getAttribute('value'),
          }),
          from
        ),
        { depth: null }
      );
    }
    if (screenshot && rate === 1) {
      await mkdir(dirname(screenshot), { recursive: true });
      await panel.screenshot({ path: screenshot, timeout: 15000 });
    }
    if (stable) {
      const rows = panel.locator('.copy-parameters tbody tr');
      assert.equal(await rows.count(), 5);
      const toggle = panel.locator('#copy-show-all');
      await toggle.check();
      assert.equal(await rows.count(), HEAD_PARAMETERS.length);
      await toggle.uncheck();
      assert.equal(await rows.count(), 5);
    }
    if (rate === 1) {
      context.off('request', recordRequest);
      if (stable) {
        await checkHighlightColors(panel);
      }
      await checkWorkspace(page);
    }
    return result;
  } finally {
    await context.close();
  }
}

export async function checkAppCopy({
  skipBuild = false,
  screenshot = join(ROOT, 'docs/screenshots/copy-voice.png'),
} = {}) {
  const available = await playwrightChromium();
  assert.ok(
    available,
    'Install Playwright and Chromium as described in the example app README.'
  );
  if (!skipBuild) {
    build();
  }
  const temporary = await mkdtemp(join(tmpdir(), 'voice-copy-'));
  const server = await createStaticServer(
    join(ROOT, 'examples/universal-app/dist')
  );
  const wav = join(temporary, 'female.wav');
  let browser;
  try {
    await writeFile(wav, encodeWav(copyFixture(SECONDS, RATE), RATE));
    browser = await available.chromium.launch({
      executablePath: available.path,
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${wav}%noloop`,
      ],
    });
    const results = [];
    for (const rate of [1, 6]) {
      results.push(await checkRate(browser, server.url, rate, screenshot));
    }
    return results;
  } finally {
    await browser?.close();
    await server.close();
    await rm(temporary, { recursive: true, force: true });
  }
}

export function assertCopyResults(results) {
  assert.deepEqual(
    results.map(({ rate }) => rate),
    [1, 6],
    'Both CPU rates must run'
  );
  const failures = [];
  for (const { rate, stable, elapsed, longest, requests, status } of results) {
    if (
      !stable ||
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      elapsed > RECORDING_MS
    ) {
      failures.push(
        `CPU ×${rate} did not reach stable within ${SECONDS} s. Last status: ${status}`
      );
    }
    if (!Number.isFinite(longest) || longest < 0 || longest > 100) {
      failures.push(
        `CPU ×${rate} main-thread task took ${longest} ms (limit: 100 ms)`
      );
    }
    if (requests.length) {
      failures.push(`CPU ×${rate} made ${requests.length} network request(s)`);
    }
  }
  assert.deepEqual(failures, []);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  assertCopyResults(
    await checkAppCopy({ skipBuild: process.argv.includes('--skip-build') })
  );
}
