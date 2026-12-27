/** Fit in a worker so even a reference-tier search can be cancelled. */
import { createEngine, fitVoice } from '../../../../src/index.js';

globalThis.addEventListener('message', async (event) => {
  const { samples, sampleRate, iterations = 4, ...options } = event.data;
  try {
    // Preserve the previous matchVoiceSteps protocol for callers using rounds.
    const total =
      options.maxRenders ??
      10 * Math.min(12, Math.max(1, Math.round(iterations)));
    const { head, preset, features, distance, renders } = fitVoice(
      samples,
      sampleRate,
      {
        ...options,
        engine: await createEngine(),
        maxRenders: total,
        onStep: ({ renders: step, distance }) =>
          globalThis.postMessage({ type: 'step', step, total, distance }),
      }
    );
    globalThis.postMessage({
      type: 'done',
      head,
      preset,
      features,
      distance,
      renders,
    });
  } catch (error) {
    globalThis.postMessage({ type: 'error', message: error.message });
  }
});
