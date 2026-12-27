/** Exercise the playback and returned recognition timelines in the app. Unlicense. */
import { LANGUAGES, synthesize, recognize } from '../src/index.js';
import { goldenRecordings } from '../tests/helpers/golden.js';
import { recognitionTimeline } from '../examples/universal-app/src/components/recognition-timeline.js';
import { checkHighlights } from '../tests/helpers/check-highlights.js';

function check(id, text, timeline) {
  console.log(id, checkHighlights(text, timeline));
}

function hear(id, lang, { samples, sampleRate }) {
  const heard = recognize(samples, sampleRate, {
    languages: [lang],
    engine: 'js',
    modes: false,
  });
  const { text, timeline } = recognitionTimeline(heard);
  check(id, text, timeline);
}
const tier = process.argv[2] ?? 'telephone';
console.log('id syllables');
for (const [lang, { sample }] of Object.entries(LANGUAGES)) {
  const output = synthesize(sample, { lang, engine: 'js', tier, seed: 1 });
  check(`play-${lang}`, sample, output.timeline);
  hear(`hear-${lang}`, lang, output);
}
if (process.argv.includes('--golden')) {
  for await (const item of goldenRecordings()) {
    hear(item.id, item.lang, item);
  }
}
