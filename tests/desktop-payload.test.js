import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect } from 'test-anywhere';
import { itUnless, sandboxed } from './helpers/skip.js';

itUnless(sandboxed)(
  'only accepts a populated ASAR for the selected desktop target',
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'desktop-output-'));
    const output = join(cwd, 'examples/universal-app/out');
    const check = (os, arch) =>
      spawnSync('bash', [resolve('scripts/check-desktop-payload.sh')], {
        cwd,
        env: { ...process.env, RUNNER_OS: os, RUNNER_ARCH: arch },
      }).status;
    try {
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'builder-debug.yml'), 'metadata');
      for (const [os, arch, dir] of [
        ['Linux', 'X64', 'linux-unpacked/resources'],
        ['Windows', 'X64', 'win-unpacked/resources'],
        [
          'macOS',
          'ARM64',
          'mac-arm64/Universal Example App.app/Contents/Resources',
        ],
        ['macOS', 'X64', 'mac/Universal Example App.app/Contents/Resources'],
      ]) {
        const file = join(output, dir, 'app.asar');
        expect(check(os, arch)).toBe(1);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, '');
        expect(check(os, arch)).toBe(1);
        writeFileSync(file, 'payload');
        expect(check(os, arch)).toBe(0);
      }
      expect(check('Linux', 'ARM64')).toBe(1);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);
