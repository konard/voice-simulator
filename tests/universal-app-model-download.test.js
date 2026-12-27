import { describe, it, expect } from 'test-anywhere';
import { downloadModel } from '../examples/universal-app/src/viewer/model-download.js';

describe('explicit character downloads', () => {
  it('passes the cancellation signal, omits credentials and joins streamed chunks', async () => {
    const { signal } = new AbortController();
    const chunks = [new Uint8Array([1, 2]), new Uint8Array([3])];
    const request = (address, options) => {
      expect(address.protocol).toBe('https:');
      expect(options.credentials).toBe('omit');
      expect(options.referrerPolicy).toBe('no-referrer');
      expect(options.redirect).toBe('error');
      expect(options.signal).toBe(signal);
      const read = () => ({ done: chunks.length === 0, value: chunks.shift() });
      return { ok: true, body: { getReader: () => ({ read }) } };
    };
    const { name, data } = await downloadModel(
      'https://example.invalid/face.glb?key=1',
      signal,
      request
    );
    expect(name).toBe('face.glb');
    expect(Array.from(new Uint8Array(data))).toEqual([1, 2, 3]);
  });
  it('rejects non-HTTPS URLs before sending and cancels oversized downloads', async () => {
    let requests = 0;
    let cancelled = false;
    const request = () => {
      requests++;
      const reader = {
        read: () => ({ value: { byteLength: 64000001 }, done: false }),
        cancel: () => {
          cancelled = true;
        },
      };
      return { ok: true, body: { getReader: () => reader } };
    };
    for (const url of [
      'file:///face.glb',
      'http://example.invalid/face.glb',
      'https://example.invalid/face.glb',
    ]) {
      const failure = await downloadModel(url, undefined, request).catch(
        (problem) => problem
      );
      expect(failure instanceof Error).toBe(true);
    }
    expect(requests).toBe(1);
    expect(cancelled).toBe(true);
  });
});
