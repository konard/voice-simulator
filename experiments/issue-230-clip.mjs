// Locate a named clip without fetching the entire sorted Common Voice tar.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const { datasets } = JSON.parse(readFileSync('datasets/registry.json'));
const source = datasets.find(
  ({ id }) => id === 'common-voice-22-yellow'
).source;
const base = source.files[0].url.split('?')[0];
const name = 'common_voice_en_18399610.mp3';
function read(start, size, clip) {
  return execFileSync('curl', [
    '-fsSL',
    '--max-filesize',
    String(size),
    '--range',
    `${start}-${start + size - 1}`,
    `${base}?download=true&clip=${clip}`,
  ]);
}
let lo = 0,
  hi = 706425856;
for (let step = 0; step < 24 && lo < hi; step++) {
  const length = Math.min(hi - lo, 131072);
  const start = Math.floor((lo + hi - length) / 1024) * 512;
  const part = read(start, length, start);
  let found = false;
  for (let offset = 0; offset < part.length; offset += 512) {
    const entry = part
      .toString('ascii', offset, offset + 100)
      .split('\0')[0]
      .split('/')[1];
    if (!/^common_voice_en_\d+\.mp3$/.test(entry)) {
      continue;
    }
    found = true;
    const header = start + offset;
    const size = parseInt(
      part.toString('ascii', offset + 124, offset + 136),
      8
    );
    if (entry === name) {
      const data = read(header + 512, size, name);
      console.log({
        name,
        offset: header + 512,
        size,
        sha256: createHash('sha256').update(data).digest('hex'),
      });
      mkdirSync('.datasets/common-voice-22-yellow', { recursive: true });
      writeFileSync(`.datasets/common-voice-22-yellow/${name}`, data);
      process.exit(0);
    }
    if (entry < name) {
      lo = header + 512 + Math.ceil(size / 512) * 512;
    } else {
      hi = header;
      break;
    }
  }
  console.log({ step, lo, hi });
  if (!found) {
    throw new Error('Archive window has no header');
  }
}
throw new Error('Clip missing');
