// One off-thread reading. Termination also interrupts synchronous DSP.
export function renderNarration(text, physics, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('./narration-worker.js', import.meta.url),
      {
        type: 'module',
      }
    );
    const finish = (audio, message) => {
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (message) {
        reject(new Error(message));
      } else {
        resolve(audio);
      }
    };
    const cancel = () => finish(null);
    signal.addEventListener('abort', cancel);
    worker.onerror = (event) => finish(null, event.message || 'Reader error');
    worker.onmessage = ({ data }) => finish(data, data.error);
    worker.postMessage({ text, physics });
  });
}
