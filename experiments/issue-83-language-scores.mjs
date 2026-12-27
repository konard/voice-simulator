/** Compare early language pruning on the same low-cost word search. Unlicense. */
import { getHmmModel } from '../src/recognition/hmm-model.js';
import { getNetwork } from '../src/recognition/hmm-network.js';
import { hmmFeatures } from '../src/recognition/hmm-features.js';
import {
  decodeWords,
  HMM_LOW_MULTILINGUAL_SEARCH,
} from '../src/recognition/hmm-decode.js';
import { loadGolden } from '../tests/helpers/golden.js';
const languages = ['en', 'ru', 'hi', 'zh'];
const model = getHmmModel();
const network = getNetwork(model, languages);
const ids = process.argv.slice(2);
for (const { id, samples, sampleRate } of loadGolden()) {
  if (ids.length && !ids.includes(id)) {
    continue;
  }
  const { feats, frames, tone } = hmmFeatures(
    samples,
    sampleRate,
    model.lda,
    undefined,
    { framePitch: true }
  );
  const search = { ...HMM_LOW_MULTILINGUAL_SEARCH, tone };
  const normal = decodeWords(network, feats, frames, search);
  const kept = decodeWords(network, feats, frames, {
    ...search,
    languageBeam: Infinity,
  });
  // Languages whose search stops at a partial word can return scores
  // for different prefixes. Compare labels and coverage, never raw scores.
  const describe = ({ lang, words }) => ({
    lang,
    last: words.at(-1)?.end,
    count: words.length,
    unknown: words.filter((w) => w.oov).length,
  });
  console.log(
    JSON.stringify({
      id,
      frames,
      normal: describe(normal),
      kept: describe(kept),
    })
  );
}
