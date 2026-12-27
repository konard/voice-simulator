/**
 * Render jobs of the Rust renderer (issues 22, 23): `renderJob` writes the
 * configuration, the packed voxel model of the 3D solver and every frame of
 * a render as little-endian f64 values,
 * WebAssembly renders a job in one call like RustVoiceRenderer renders the
 * plan, and `voice-simulator-cli render-job` renders the same job natively
 * with the same SHA-256.
 *
 * The WebAssembly tests skip without src/engine/voice-simulator.wasm (see
 * ./helpers/rust-engine.js). The CLI test needs the binary: it uses
 * VOICE_SIMULATOR_CLI, else target/release or target/debug, and skips
 * without one unless REQUIRE_CLI=1, which CI sets after building it.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it as alwaysIt } from 'test-anywhere';

import {
  renderJob,
  renderJobRust,
  renderPlanRust,
} from '../src/engine/rust-renderer.js';
import { withVoiceServer } from './helpers/voice-server.js';
import { runCli } from '../bin/voice-simulator.js';
import { RENDERER_CONFIG } from '../src/engine/layout.js';
import { prepareUtterance } from '../src/synthesize.js';
import { loadRustEngine, noRust } from './helpers/rust-engine.js';
import { itUnless } from './helpers/skip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = globalThis.process?.env ?? {};

/** The CLI binary, or null. */
function findCli() {
  const candidates = [
    env.VOICE_SIMULATOR_CLI,
    path.join(root, 'target/release/voice-simulator-cli'),
    path.join(root, 'target/debug/voice-simulator-cli'),
  ];
  return candidates.find((file) => file && existsSync(file)) ?? null;
}

const cli = findCli();
if (env.REQUIRE_CLI === '1' && !cli) {
  throw new Error(
    'REQUIRE_CLI=1 but voice-simulator-cli is missing; run cargo build --release -p voice-simulator-cli'
  );
}
const noCli =
  noRust ??
  (cli
    ? null
    : 'no voice-simulator-cli; run cargo build --release -p voice-simulator-cli');

/** SHA-256 of the little-endian bytes of a Float32Array. */
function sha256(samples) {
  return createHash('sha256')
    .update(
      new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
    )
    .digest('hex');
}

function helloJob(tier) {
  const { plan, renderOptions } = prepareUtterance('Hello world.', {
    tier,
    seed: 1,
  });
  return { plan, renderOptions, job: renderJob(plan, renderOptions) };
}

describe('Rust render jobs (issue 22)', () => {
  alwaysIt('renderJob lays out config, frames and sample count', () => {
    const { job } = helloJob('minimal');
    const view = new DataView(job.bytes.buffer);
    const value = (index) => view.getFloat64(index * 8, true);
    const configLength = job.config.length;
    expect(value(0)).toBe(configLength);
    expect(value(1 + RENDERER_CONFIG.TOTAL_SAMPLES)).toBe(job.samples);
    expect(value(1 + configLength)).toBe(0);
    expect(value(2 + configLength)).toBe(job.frameCount);
    const total = job.bytes.length / 8;
    expect(total).toBe(configLength + job.frames.length + 4);
    expect(value(total - 1)).toBe(job.samples);
    const blockSize = job.config[RENDERER_CONFIG.BLOCK_SIZE];
    expect(job.frameCount).toBe(Math.ceil(job.samples / blockSize));
  });

  alwaysIt('a job of the 3D solver carries the packed model', () => {
    const { job } = helloJob('high');
    const view = new DataView(job.bytes.buffer);
    const value = (index) => view.getFloat64(index * 8, true);
    const configLength = job.config.length;
    expect(job.config[RENDERER_CONFIG.SOLVER]).toBe(1);
    expect(job.model.length % 8).toBe(0);
    expect(job.model.length).toBeGreaterThan(0);
    expect(value(1 + configLength)).toBe(job.model.length);
    const start = 8 * (2 + configLength);
    expect([...job.bytes.subarray(start, start + job.model.length)]).toEqual([
      ...job.model,
    ]);
    const after = 2 + configLength + job.model.length / 8;
    expect(value(after)).toBe(job.frameCount);
    expect(value(job.bytes.length / 8 - 1)).toBe(job.samples);
  });

  itUnless(noRust)('a job renders like the plan', async () => {
    const engine = await loadRustEngine();
    const { plan, renderOptions, job } = helloJob('minimal');
    const fromJob = renderJobRust(engine, job);
    const fromPlan = renderPlanRust(engine, plan, renderOptions);
    expect(sha256(fromJob)).toBe(sha256(fromPlan));
  });

  itUnless(noCli)(
    'voice-simulator-cli render-job prints the WebAssembly SHA-256',
    async () => {
      const engine = await loadRustEngine();
      const folder = mkdtempSync(path.join(tmpdir(), 'render-job-'));
      try {
        for (const tier of ['minimal', 'low', 'medium', 'high']) {
          const { job } = helloJob(tier);
          const file = path.join(folder, `${tier}.job`);
          writeFileSync(file, job.bytes);
          const result = spawnSync(cli, ['render-job', file], {
            encoding: 'utf8',
          });
          expect(result.status).toBe(0);
          const printed = /^sha256 ([0-9a-f]{64})$/m.exec(result.stdout)?.[1];
          const wasm = sha256(renderJobRust(engine, job));
          globalThis.console.log(`render-job (${tier}) ${printed} ${wasm}`);
          expect(printed).toBe(wasm);
          expect(result.stdout).toMatch(/^samples \d+$/m);
          expect(result.stdout).toMatch(/^seconds [\d.]+$/m);
        }
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  );
});

itUnless(noCli)(
  'renders CLI and HTTP files natively with the same samples as Wasm',
  async () => {
    const before = env.VOICE_SIMULATOR_CLI;
    const folder = mkdtempSync(path.join(tmpdir(), 'native-pcm-'));
    try {
      env.VOICE_SIMULATOR_CLI = cli;
      const say = async (engine) => {
        const out = path.join(folder, `${engine}.wav`);
        const lines = [];
        const status = await runCli(
          [
            'say',
            'Hello',
            '--tier',
            'telephone',
            '--seed',
            '1',
            '--engine',
            engine,
            '--out',
            out,
            '--json',
          ],
          { stdout: (line) => lines.push(line) }
        );
        expect(status).toBe(0);
        expect(JSON.parse(lines[0]).native).toBe(engine === 'auto');
        return readFileSync(out);
      };
      const wasm = await say('rust');
      expect((await say('auto')).equals(wasm)).toBe(true);
      await withVoiceServer({}, async (base) => {
        const url = `${base}/api/synthesize?text=Hello&tier=telephone&head=random&seed=1`;
        const response = await fetch(url);
        expect(response.headers.get('x-voice-native')).toBe('true');
        expect(wasm.equals(new Uint8Array(await response.arrayBuffer()))).toBe(
          true
        );
        const js = await fetch(`${url}&engine=js`);
        expect(js.headers.get('x-voice-native')).toBe('false');
        expect((await js.arrayBuffer()).byteLength).toBe(wasm.length);
      });
    } finally {
      if (before === undefined) {
        delete env.VOICE_SIMULATOR_CLI;
      } else {
        env.VOICE_SIMULATOR_CLI = before;
      }
      rmSync(folder, { recursive: true, force: true });
    }
  }
);
