import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'test-anywhere';
import {
  HANG_GUARD_MS,
  killTree,
  removeFixture,
  runBounded,
} from './helpers/bounded-run.js';
import { itUnless, sandboxed } from './helpers/skip.js';

const failWith = (code) => () => {
  throw Object.assign(new Error(code), { code });
};

function traceProbe(pid, state) {
  if (!sandboxed && process.env.BOUNDED_RUN_DEBUG === '1') {
    console.error(`Fixture PID ${pid}: ${state}`);
  }
}

function isAlive(pid) {
  // A single procfs observation supplies both existence and state.
  if (process.platform === 'linux') {
    return linuxTaskAlive(pid);
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    traceProbe(pid, error.code);
    if (error.code === 'ESRCH') {
      return false;
    }
    if (error.code === 'EPERM') {
      return true;
    }
    throw error;
  }
}

function linuxTaskAlive(pid, read = readFileSync) {
  // A killed orphan can stay a zombie until init reaps it. The command
  // name may itself contain closing parentheses, so use its last delimiter.
  try {
    const stat = read(`/proc/${pid}/stat`, 'utf8');
    const state = stat[stat.lastIndexOf(') ') + 2];
    traceProbe(pid, state);
    return state !== 'Z' && state !== 'X';
  } catch (error) {
    // Reaped before opening stat (ENOENT) or between open and read (ESRCH).
    traceProbe(pid, error.code);
    if (error.code === 'ENOENT' || error.code === 'ESRCH') {
      return false;
    }
    throw error;
  }
}

async function waitForExit(pid, probe = isAlive, retries = 50) {
  // taskkill can return before teardown. Once gone, never probe the PID again.
  for (let attempt = 0; attempt < retries; attempt++) {
    if (!probe(pid)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  return !probe(pid);
}

describe('fixture process exit', () => {
  it('stops polling at the first observed exit', async () => {
    let calls = 0;
    // A subsequent lookup could see a different process using this PID.
    const exited = await waitForExit(42, () => ++calls > 1);
    expect(exited).toBe(true);
    expect(calls).toBe(1);
  });

  it('fails when the process is still alive at the deadline', async () => {
    expect(await waitForExit(42, () => true, 0)).toBe(false);
  });

  it('recognizes a Linux process reaped before or after opening its stat file', () => {
    expect(linuxTaskAlive(42, failWith('ENOENT'))).toBe(false);
    expect(linuxTaskAlive(42, failWith('ESRCH'))).toBe(false);
    assert.throws(() => linuxTaskAlive(42, failWith('EIO')), /EIO/);
  });

  it('distinguishes terminal Linux states from a live process by the state field', () => {
    for (const [state, alive] of [
      ['X', false],
      ['Z', false],
      ['S', true],
    ]) {
      const read = () => `42 (worker) Z) ${state} 1 42`;
      expect(linuxTaskAlive(42, read)).toBe(alive);
    }
  });
});

// The child starts a grandchild that shares its output pipe and outlives it,
// like cmd.exe starting npx: only a tree kill ends both.
const PARENT = `
const { spawn } = require('node:child_process');
// Outlast the entire assertion window even if the kill fails.
const grandchild = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'], {
  stdio: 'inherit',
});
console.log('grandchild ' + grandchild.pid);
setInterval(() => {}, 1000);
`;

describe('killTree', () => {
  it('kills the whole tree with taskkill on Windows', () => {
    const calls = [];
    killTree(42, {
      platform: 'win32',
      run: (...args) => calls.push(args),
    });
    expect(calls).toEqual([
      ['taskkill', ['/pid', '42', '/T', '/F'], { stdio: 'ignore' }],
    ]);
  });

  it('kills the process group on POSIX', () => {
    const calls = [];
    killTree(42, {
      platform: 'linux',
      kill: (...args) => calls.push(args),
    });
    expect(calls).toEqual([[-42, 'SIGKILL']]);
  });

  it('ignores a group that has already exited, and nothing else', () => {
    killTree(42, { platform: 'linux', kill: failWith('ESRCH') });
    assert.throws(
      () => killTree(42, { platform: 'linux', kill: failWith('EPERM') }),
      /EPERM/
    );
  });
});

describe('runBounded', () => {
  itUnless(sandboxed)(
    'returns the output of a successful command',
    async () => {
      const result = await runBounded(
        'node',
        ['-e', 'console.log("out"); console.error("err")'],
        { timeout: HANG_GUARD_MS }
      );
      expect(result.stdout).toBe('out\n');
      expect(result.stderr).toBe('err\n');
    }
  );

  itUnless(sandboxed)(
    'reports the exit code and output of a failure',
    async () => {
      await assert.rejects(
        runBounded('node', ['-e', 'console.error("bad"); process.exit(3)'], {
          timeout: HANG_GUARD_MS,
        }),
        (error) =>
          error.code === 3 &&
          !error.timedOut &&
          error.stderr === 'bad\n' &&
          /exited with code 3/.test(error.message)
      );
    }
  );

  itUnless(sandboxed)(
    'kills descendants on timeout and reports the timeout',
    async () => {
      let failure;
      try {
        await runBounded('node', ['-e', PARENT], { timeout: 2000 });
      } catch (error) {
        failure = error;
      }
      assert.ok(failure, 'the command must not succeed');
      expect(failure.timedOut).toBe(true);
      expect(failure.message).toContain('timed out after 2000 ms');
      // The pipes closed by themselves, so no descendant kept them open.
      expect(failure.elapsedMs).toBeLessThan(6000);
      const pid = Number(/grandchild (\d+)/.exec(failure.stdout)?.[1]);
      assert.ok(pid > 0, `no grandchild pid in ${failure.stdout}`);
      expect(await waitForExit(pid)).toBe(true);
    }
  );

  itUnless(sandboxed)(
    'settles when a descendant escapes the kill and holds the pipes',
    async () => {
      // A detached grandchild leaves the POSIX process group. Windows
      // taskkill /T still finds it by parent process, so the run settles there too.
      const escaped = PARENT.replace(
        "stdio: 'inherit'",
        "stdio: 'inherit', detached: true"
      );
      let failure;
      try {
        await runBounded('node', ['-e', escaped], {
          timeout: 1000,
          closeAfterKillMs: 500,
        });
      } catch (error) {
        failure = error;
      }
      assert.ok(failure, 'the command must not succeed');
      expect(failure.timedOut).toBe(true);
      const pid = Number(/grandchild (\d+)/.exec(failure.stdout)?.[1]);
      assert.ok(pid > 0, `no grandchild pid in ${failure.stdout}`);
      if (isAlive(pid)) {
        process.kill(pid, 'SIGKILL');
      }
    }
  );
});

describe('removeFixture', () => {
  const busy = () => {
    throw new Error('EBUSY: resource busy or locked, rm');
  };

  it('fails a passing test whose fixture cannot be removed', () => {
    assert.throws(() => removeFixture('dir', undefined, busy), /EBUSY/);
  });

  it('keeps the test failure when cleanup fails too', () => {
    const original = console.error;
    const logged = [];
    console.error = (message) => logged.push(message);
    try {
      removeFixture('dir', new Error('timed out'), busy);
    } finally {
      console.error = original;
    }
    expect(logged).toEqual([
      'Fixture cleanup also failed: Error: EBUSY: resource busy or locked, rm',
    ]);
  });
});
