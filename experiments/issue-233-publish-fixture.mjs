// Offline publishing seam. npm pack runs normally in a temporary checkout.
import { register } from 'command-stream';
import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let integrity;
register('npm', ({ args }) => {
  const [command, file, ...flags] = args;
  assert.equal(command, 'publish');
  assert.deepEqual(flags, [
    '--access',
    'public',
    '--provenance',
    '--fetch-retries=0',
  ]);
  integrity = `sha512-${createHash('sha512')
    .update(readFileSync(file))
    .digest('base64')}`;
  appendFileSync(process.env.PUBLISH_TRACE, `${file}\n`);
  return { code: 0, stdout: 'Simulated publish' };
});

globalThis.fetch = (url) => {
  assert.match(url, /^http:\/\/127\.0\.0\.1:1\/fixture\/1\.2\.3\?/);
  if (process.env.PUBLISH_COLLISION) {
    integrity = 'different';
  }
  return integrity
    ? globalThis.Response.json({
        name: 'fixture',
        version: '1.2.3',
        dist: { integrity },
      })
    : new globalThis.Response('', { status: 404 });
};
