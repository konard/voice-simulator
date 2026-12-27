/** Isolate native binary selection from concurrent CLI and server tests. Unlicense. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from 'test-anywhere';
import { runCli } from '../../bin/voice-simulator.js';
import { withVoiceServer } from './voice-server.js';

const folder = mkdtempSync(path.join(tmpdir(), 'native-pcm-'));
try {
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
  rmSync(folder, { recursive: true, force: true });
}
