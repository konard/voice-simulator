/** Explicit, single-model requests. Keep external references disabled in
 * the loader, including for files chosen locally. */
export async function downloadModel(url, signal, request = fetch) {
  const address = new URL(url);
  if (address.protocol !== 'https:' || address.username || address.password) {
    throw new Error('HTTPS required');
  }
  const response = await request(address, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) {
    throw new Error('Request failed');
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > 64_000_000) {
      await reader.cancel();
      throw new Error('Model too large');
    }
    chunks.push(value);
  }
  return {
    name: address.pathname.split('/').at(-1) || 'model',
    data: await new Blob(chunks).arrayBuffer(),
  };
}
