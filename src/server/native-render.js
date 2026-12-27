/** Complete-file renders for the Node CLI and HTTP server. Unlicense. */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { endianness } from 'node:os';
import { fileURLToPath, URL } from 'node:url';
import { renderJob } from '../engine/rust-renderer.js';
import {
  finishSynthesis,
  prepareUtterance,
  synthesize,
} from '../synthesize.js';

// Resolve relative to the installation, never the input text, HTTP parameters
// or the caller's working directory.
function nativeCli() {
  const explicit = globalThis.process?.env?.VOICE_SIMULATOR_CLI;
  if (explicit) {
    return explicit;
  }
  const suffix = globalThis.process?.platform === 'win32' ? '.exe' : '';
  const binary = fileURLToPath(
    new URL(
      `../../target/release/voice-simulator-cli${suffix}`,
      import.meta.url
    )
  );
  return existsSync(binary) ? binary : null;
}

function runNative(cli, job, threads) {
  const size = job.samples * Float32Array.BYTES_PER_ELEMENT;
  return new Promise((resolve, reject) => {
    const child = execFile(
      cli,
      ['render-pcm', '--threads', String(threads)],
      {
        encoding: 'buffer',
        maxBuffer: Math.max(4096, size),
      },
      (error, pcm) => {
        if (error) {
          reject(error);
        } else if (pcm.length !== size) {
          reject(
            new Error(
              `Native renderer returned ${pcm.length} bytes, expected ${size}`
            )
          );
        } else {
          if (endianness() === 'BE') {
            pcm.swap32();
          }
          resolve(new Float32Array(pcm.buffer, pcm.byteOffset, job.samples));
        }
      }
    );
    child.stdin.on('error', reject);
    child.stdin.end(job.bytes);
  });
}

export async function synthesizeFile(text, options) {
  const engine = options.engine;
  const cli = engine?.requested === 'auto' ? nativeCli() : null;
  if (!cli) {
    return { ...synthesize(text, options), native: false };
  }
  const prepared = prepareUtterance(text, options);
  let job;
  try {
    job = renderJob(prepared.plan, prepared.renderOptions);
  } catch (error) {
    if (error.code !== 'ENGINE_UNSUPPORTED') {
      throw error;
    }
    return { ...synthesize(text, options), native: false };
  }
  const samples = await runNative(cli, job, options.threads ?? engine.threads);
  return { ...finishSynthesis(prepared, samples, options), native: true };
}
