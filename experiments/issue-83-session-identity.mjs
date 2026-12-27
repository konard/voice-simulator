/** Inspect speaker changes and rate proposals in the recovery test. Unlicense. */
import {
  createVoiceSession,
  loadVoice,
  presetHeadConfig,
  synthesize,
} from '../src/index.js';

const RATE = 16000;
const TEXT =
  'A little bird sings in the morning. We heard it again across the green field. ' +
  'The road climbed slowly through the forest toward a house beside the river. ' +
  'She turned around and saw the lights come on in every room. ' +
  'They brought some tea and set the table before walking home together. ' +
  'The wind blew through the trees while we looked for a place to rest.';

function render(name) {
  const head =
    name === 'custom'
      ? {
          ...presetHeadConfig('male'),
          vocalTractLength: 17.8,
          pitch: 100,
          speechRate: 0.85,
        }
      : presetHeadConfig(name);
  const { samples } = synthesize(TEXT, {
    head,
    lang: 'en',
    seed: 1,
    tier: 'minimal',
    sampleRate: RATE,
    engine: 'js',
  });
  return samples;
}

const cases = process.argv.slice(2);
for (const name of cases.length ? cases : ['custom', 'female']) {
  const session = createVoiceSession({
    sampleRate: RATE,
    languages: ['en'],
    ...(name === 'switch' ? {} : { window: 20, maxIterations: 12 }),
    profile(message) {
      if (message.startsWith('Speaker ')) {
        console.log(name, message);
      }
    },
  });
  session.on('state', ({ state, time, reason }) =>
    console.log(name, time, state, reason)
  );
  session.on('voice', ({ pass, voice, distance, uncertainty }) => {
    const { vocalTractLength, pitch, speechRate } = loadVoice(voice).head;
    console.log(
      name,
      pass,
      'fit',
      vocalTractLength,
      pitch,
      speechRate,
      distance,
      uncertainty?.speechRate
    );
  });
  const length = (name === 'switch' ? 12 : 20) * RATE;
  for (const speaker of name === 'switch' ? ['male', 'female'] : [name]) {
    const samples = render(speaker);
    for (let start = 0; start < length; start += 4096) {
      session.push(samples.subarray(start, Math.min(start + 4096, length)));
    }
  }
  session.flush();
}
