/** Short probe of the real fitting passes on a fixed snapshot. Unlicense. */
import assert from 'node:assert/strict';
import { sessionPasses } from '../src/session/passes.js';
import { phoneObservations } from '../src/session/refine.js';
import { synthesize, presetHeadConfig } from '../src/index.js';

const settings = {
  sampleRate: 16000,
  languages: ['en'],
  language: 'en',
  recognitionEngine: 'js',
  engine: 'js',
  level: 'medium',
  preset: 'any',
  stablePasses: 2,
  tolerance: 0.02,
};

function run(work) {
  for (let step = work.next(); ; step = work.next()) {
    if (step.done) {
      return step.value;
    }
  }
}

function report(label, { voice, distance, stable }) {
  const { vocalTractLength, pitch, speechRate } = voice.head;
  console.log(
    [
      label,
      ...[vocalTractLength, pitch, speechRate, distance].map((x) =>
        x.toFixed(5)
      ),
      Boolean(stable),
    ].join(',')
  );
}

console.log(
  'Fixed 3.5 s snapshots, minimal, 16 kHz, JS. No transcript or speaker supplied to the estimator.'
);
console.log('Stage,tract_cm,pitch_Hz,speechRate,distance,stable');
for (const name of ['male', 'female']) {
  const { samples, sampleRate } = synthesize(
    'A little bird sings in the morning. We heard it again.',
    {
      tier: 'minimal',
      sampleRate: settings.sampleRate,
      lang: 'en',
      head: presetHeadConfig(name),
      engine: 'js',
      seed: 1,
    }
  );
  assert.equal(sampleRate, settings.sampleRate);
  const input = samples.slice(0, 3.5 * sampleRate);
  const fit = run(sessionPasses.fitting(input, {}, settings));
  report(`${name} fit`, fit);
  let current = run(sessionPasses.inverting(input, fit, settings));
  assert.ok(current.usable);
  const tokens = run(phoneObservations(current.reading, fit.voice, settings));
  console.log(
    'Timed phones',
    tokens.length,
    'with finite vowel ratios',
    tokens.filter((t) => Number.isFinite(t.tractRatio)).length
  );
  let stableCount = 0;
  for (let i = 1; i <= 4 && !current.stable; i++) {
    const next = run(
      sessionPasses.refining(input, { ...current, stableCount }, settings)
    );
    assert.ok(next.distance <= current.distance);
    current = next;
    stableCount = current.unchanged ? stableCount + 1 : 0;
    report(`${name} pass ${i}`, current);
  }
}
