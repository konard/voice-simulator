import { Buffer } from 'node:buffer';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { scanAudio } from './scan-audio.mjs';

function readScan(source) {
  const fd = openSync(source, 'r');
  try {
    const input = fstatSync(fd);
    if (!input.isFile() || input.size > 32 * 1024 * 1024) {
      throw new Error('Expected a regular scan file up to 32 MiB');
    }
    const bytes = Buffer.alloc(input.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!n) {
        throw new Error('Incomplete scan file');
      }
      offset += n;
    }
    return JSON.parse(bytes.toString('utf8'));
  } finally {
    closeSync(fd);
  }
}

const [, , source, folder] = process.argv;
if (!source || !folder) {
  throw new Error('Usage: node native/export-audio.mjs take.json new-folder');
}
const { timing, wavs } = scanAudio(readScan(source));
mkdirSync(folder, { mode: 0o700 });
const options = { flag: 'wx', mode: 0o600 };
for (const [index, wav] of wavs.entries()) {
  writeFileSync(join(folder, `channel-${index + 1}.wav`), wav, options);
}
writeFileSync(join(folder, 'timing.json'), JSON.stringify(timing), options);
console.log(`${wavs.length} channels, ${timing.gaps.length} zero-filled gaps`);
