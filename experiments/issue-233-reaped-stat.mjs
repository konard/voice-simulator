// On Linux, keep the procfs descriptor open across reaping to make the
// read-after-exit race deterministic without racing PID reuse or adding sleeps.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, openSync, readSync } from 'node:fs';

const child = spawn('cat', [], { stdio: ['pipe', 'ignore', 'ignore'] });
const exited = once(child, 'exit');
const fd = openSync(`/proc/${child.pid}/stat`, 'r');
child.stdin.end();
await exited;
try {
  const bytes = readSync(fd, new Uint8Array(128), 0, 128, null);
  console.log({ bytes });
} catch (error) {
  console.log({ name: error.name, code: error.code, message: error.message });
} finally {
  closeSync(fd);
}
