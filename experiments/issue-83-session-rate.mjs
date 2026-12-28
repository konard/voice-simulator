/** Inspect the acoustic cost around the duration estimate. Unlicense. */
import { fitVoice, presetHeadConfig, synthesize } from '../src/index.js';
import { sessionPasses } from '../src/session/passes.js';
import { phoneObservations, refit, scoreVoice } from '../src/session/refine.js';

function run(work) {
  for (let step = work.next(); ; step = work.next()) {
    if (step.done) {
      return step.value;
    }
  }
}

const settings = {
  sampleRate: 16000,
  languages: ['en'],
  language: 'en',
  recognitionEngine: 'js',
  engine: 'js',
  level: 'medium',
  preset: 'any',
};
for (const preset of ['female', 'male', 'child']) {
  const { samples, sampleRate } = synthesize(
    'A little bird sings in the morning. We heard it again across the green field.',
    {
      tier: 'minimal',
      lang: 'en',
      sampleRate: 16000,
      head: presetHeadConfig(preset),
      seed: 1,
      engine: 'js',
    }
  );
  const input = samples.slice(0, 3.5 * sampleRate);
  const fit = fitVoice(input, sampleRate, { ...settings, maxRenders: 1 });
  const voice = { head: fit.head, preset: fit.preset };
  const { reading } = run(
    sessionPasses.inverting(input, { voice, distance: fit.distance }, settings)
  );
  const tokens = run(phoneObservations(reading, voice, settings));
  const target = refit(voice, tokens);
  const evaluate = (speechRate) =>
    scoreVoice(
      { ...voice, head: { ...voice.head, speechRate } },
      fit.state,
      input,
      settings
    );
  console.log(
    preset,
    fit.head.speechRate,
    target.head.speechRate,
    fit.distance
  );
  for (const fraction of [1, 0.5, 0.25, 0.125]) {
    const rate =
      fit.head.speechRate +
      fraction * (target.head.speechRate - fit.head.speechRate);
    console.log(fraction, rate, evaluate(rate));
  }
}
