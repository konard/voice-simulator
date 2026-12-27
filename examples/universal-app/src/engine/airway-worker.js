import { fitAirway, MAX_AIRWAY_BYTES, readAirway } from '../viewer/airway.js';
import example from '../../../../tests/fixtures/dvtd/s2-22-ehe-schwa-inner-surface.stl.gz?url&inline';

async function surface(file) {
  if (!file) {
    const response = await globalThis.fetch(example);
    const stream = response.body.pipeThrough(
      new globalThis.DecompressionStream('gzip')
    );
    return new globalThis.Response(stream).arrayBuffer();
  }
  if (file.size > MAX_AIRWAY_BYTES) {
    throw new RangeError('File too large');
  }
  return file.arrayBuffer();
}

globalThis.addEventListener('message', async ({ data }) => {
  try {
    const scan = readAirway(new Uint8Array(await surface(data.file)));
    globalThis.postMessage({ scan, fit: fitAirway(scan, data.head) });
  } catch {
    globalThis.postMessage({ error: true });
  }
});
