/** Compare tone normalization rules during multilingual word search. Unlicense. */
import * as api from '../src/index.js';
import { EmissionCache } from '../src/recognition/hmm-emissions.js';
import { getHmmModel } from '../src/recognition/hmm-model.js';
import { loadGolden } from '../tests/helpers/golden.js';
import { measureErrors } from './issue-83-recognition.mjs';

// Apply each change to this process only, sharing the model and lexicons.
const evaluate = EmissionCache.prototype.evaluate;
const { stateOfKey } = getHmmModel().tone;
const classes = [0, 1, 2].map((s) => stateOfKey.filter((x) => x === s).length);
let correction;
let adjusted;
EmissionCache.prototype.evaluate = function (m, t) {
  evaluate.call(this, m, t);
  if (!this.tone || m >= this.baseStates) {
    return;
  }
  const state = stateOfKey[this.model.tone.ofState[m]];
  if (state >= 0) {
    adjusted++;
    this.value[m] += this.toneWeight * correction(this, state);
  }
};
const options = {
  level: 'low',
  languages: ['en', 'ru', 'hi', 'zh'],
  engine: 'js',
  includeModeLabels: false,
};
const ids = process.argv.slice(2);
console.log('class counts', classes);
for (const item of loadGolden()) {
  if (ids.length && !ids.includes(item.id)) {
    continue;
  }
  const samples = api.resample(item.samples, item.sampleRate, 8000);
  for (const [name, fn] of Object.entries({
    posterior: () => 0,
    peak: (cache, s) => Math.log(cache.sum[s]),
    prior: (_, s) => Math.log(classes[s]),
  })) {
    correction = fn;
    adjusted = 0;
    const result = api.recognize(samples, 8000, options);
    const { per, cer } = measureErrors(api, item, result);
    console.log(
      item.id,
      name,
      result.languages[0]?.language,
      per.edits,
      per.total,
      cer.edits,
      cer.total,
      adjusted
    );
  }
}
