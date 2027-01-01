import { readFileSync } from 'node:fs';
import { points, audioAt } from './decode.mjs';

const scan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (scan.schema !== 'voice-simulator/head-scan/1') {
  throw new Error('Expected voice-simulator/head-scan/1');
}
const frame = scan.depth[Number(process.argv[3] || 0)];
if (!frame) {
  throw new Error('Depth frame unavailable');
}
const cloud = Array.from(points(frame));
console.error(
  JSON.stringify({
    seconds: frame.seconds,
    audio: audioAt(scan.audio, frame.seconds),
    absolute: frame.absolute,
    rectified: Boolean(frame.lensDistortion),
    highQuality: frame.highQuality,
  })
);
console.log(
  [
    'ply',
    'format ascii 1.0',
    `element vertex ${cloud.length}`,
    'property float x',
    'property float y',
    'property float z',
    'end_header',
    ...cloud.map((xyz) => xyz.join(' ')),
  ].join('\n')
);
