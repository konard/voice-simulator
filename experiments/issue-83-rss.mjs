/** Linux exec measurement for the lowest-settings runner. Unlicense.
 * Run with node --max-old-space-size=64 experiments/issue-83-rss.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function report(label) {
  const status = readFileSync('/proc/self/status', 'utf8');
  const [, peak] = /^VmHWM:\s+(\d+) kB$/mu.exec(status);
  console.log(label, { maxRSS: process.resourceUsage().maxRSS, peak });
}

if (process.argv[2] === 'row') {
  report('after exec');
} else {
  // A preceding test shard has already touched a few dozen MB.
  globalThis.previous = Buffer.alloc(48 * 1024 * 1024, 1);
  report('before exec');
  process.execve(
    process.execPath,
    [
      process.execPath,
      '--max-old-space-size=64',
      fileURLToPath(import.meta.url),
      'row',
    ],
    process.env
  );
}
