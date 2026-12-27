/** Isolate search pruning from word and OOV penalties. Unlicense. */
import { synthesize } from '../src/synthesize.js';
import { hmmAudioToIpa } from '../src/recognition/hmm-stage.js';
import { pauseCuts } from '../src/recognition/recognizer-pauses.js';
import { LANGUAGES } from '../src/g2p/index.js';

const lang = process.argv[2] ?? 'fr';
const speech = synthesize(
  lang === 'fr' ? 'Je peux lire.' : LANGUAGES[lang].sample,
  {
    lang,
    seed: lang === 'fr' ? 73 : 1,
    tier: process.argv[3] ?? 'medium',
    engine: 'js',
  }
);
const last = pauseCuts(speech.samples, speech.sampleRate, 0).at(-2) ?? 0;
for (const languages of [[lang], ['en', lang]]) {
  for (const search of [
    { beam: 120, wip: -4, oovStart: -60 },
    { beam: 200, wip: -4, oovStart: -60 },
    { beam: 120, wip: -4, oovStart: -160 },
    { beam: 200, wip: -4, oovStart: -160 },
    { beam: 200, wip: -55, oovStart: -160 },
  ]) {
    const decoded = hmmAudioToIpa(
      speech.samples.subarray(last),
      speech.sampleRate,
      {
        languages,
        search: {
          ...search,
          onSilence: (lang, words, score) =>
            console.log(
              lang,
              score,
              words.map((w) => w.word)
            ),
        },
      }
    );
    console.log(
      languages,
      search.beam,
      search.wip,
      search.oovStart,
      decoded.language,
      decoded.ipa,
      decoded.words.map((w) => w.text)
    );
  }
}
