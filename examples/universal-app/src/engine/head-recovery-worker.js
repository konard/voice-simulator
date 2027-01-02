import { recoverHead } from './recover-head.js';

// Keep decoding and acoustic analysis local and off the playback thread.
globalThis.addEventListener('message', async ({ data }) => {
  try {
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    globalThis.postMessage(recoverHead(bytes, data));
  } catch {
    globalThis.postMessage({ method: 'invalid' });
  }
});
