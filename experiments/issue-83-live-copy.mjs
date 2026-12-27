/** Feed a synthetic microphone to the live app session in real time. Unlicense. */
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { copyFixture } from '../tests/helpers/copy-app-fixture.js';
import { createSessionHost } from '../examples/universal-app/src/engine/session-worker.js';

const sampleRate = Number(process.argv[2] ?? 8000);
if (![8000, 16000].includes(sampleRate)) {
  throw new RangeError('Use 8000 or 16000 Hz');
}
const chunk = sampleRate / 50;
const samples = copyFixture(20, sampleRate);
const from = performance.now();
let stable = false;
const host = createSessionHost({
  post({ type, state, reason, voicedSeconds, load, changes, message }) {
    const time = (performance.now() - from) / 1000;
    if (type === 'state') {
      console.log(time.toFixed(2), state, reason, voicedSeconds.toFixed(2));
      stable = state === 'stable';
    } else if (type === 'load' || type === 'voice') {
      console.log(time.toFixed(2), type, load?.toFixed(3) ?? changes?.pitch);
    } else if (type === 'error') {
      throw new Error(message);
    }
  },
});
await host.handle({
  type: 'start',
  sampleRate,
  level: process.argv[3] ?? 'auto',
});
for (let i = 0; i < samples.length && !stable; i += chunk) {
  const wait = (1000 * (i + chunk)) / sampleRate - performance.now() + from;
  await delay(Math.max(1, wait));
  await host.handle({ type: 'chunk', samples: samples.subarray(i, i + chunk) });
}
await host.handle({ type: 'reset' });
