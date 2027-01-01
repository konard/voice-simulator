/** Compare template options and the calibrated timed IPA decoder. Unlicense. */
import { createVoiceFitter, errorRate, parseIpa } from '../src/index.js';
import {
  decoderSettings,
  analyzeForDecode,
  prepareIpaDecode,
  resultOf,
} from '../src/recognition/decode-pipeline.js';
import { decodeSearch } from '../src/recognition/decode-search.js';
import { TUNING } from '../scripts/decoder-tuning-material.mjs';
import {
  DECODER_VOICES,
  mean,
  plannedPhones,
  renderDecoderText,
} from '../tests/helpers/decoder-material.js';
import { loadGolden } from '../tests/helpers/golden.js';

function compare({ samples, sampleRate, phones, lang, id }, voice, rate) {
  const row = { id, rate };
  for (const [name, renderedSeeds] of Object.entries({
    lpc: false,
    rendered: true,
    tuned: 'tuned',
    calibrated: undefined,
  })) {
    const options = { voice, rate, language: lang, renderedSeeds };
    const settings = decoderSettings(sampleRate, options);
    const analysis = analyzeForDecode(samples, sampleRate, options, settings);
    const { prepared, templates } = prepareIpaDecode(analysis, settings);
    const search = decodeSearch(prepared, settings.language, settings);
    const { ipa } = resultOf(analysis, settings, prepared, templates, search);
    row[name] = errorRate(phones, ipa, 'phone').rate;
  }
  console.log(JSON.stringify(row));
  return row;
}

// Use a separate performance by the same reader for the acoustic fit.
function human(lang, rows) {
  const clips = loadGolden({ lang });
  const item = clips.find((clip) =>
    clips.some(
      (peer) => peer.speaker.id === clip.speaker.id && peer.id !== clip.id
    )
  );
  const fitter = createVoiceFitter({ refine: false, language: lang });
  for (const clip of clips) {
    if (clip.speaker.id === item.speaker.id && clip.id !== item.id) {
      fitter.update(clip.samples, clip.sampleRate);
    }
  }
  const { head } = fitter.result();
  const phones = parseIpa(item.ipa)
    .tokens.filter(({ kind }) => kind === 'vowel' || kind === 'consonant')
    .map(({ symbol }) => symbol);
  for (const rate of [16000, 8000]) {
    rows.push(compare({ ...item, phones }, head, rate));
  }
}

function synthetic(lang, rows) {
  for (const [name, voice] of Object.entries(DECODER_VOICES)) {
    for (const rate of [16000, 8000]) {
      for (const [i, text] of TUNING[lang].slice(0, 2).entries()) {
        const { plan, samples } = renderDecoderText(text, voice, rate, lang);
        const phones = plannedPhones(plan).map(({ ipa }) => ipa);
        rows.push(
          compare(
            {
              id: `${lang}-${name}-${i}`,
              lang,
              samples,
              sampleRate: rate,
              phones,
            },
            voice,
            rate
          )
        );
      }
    }
  }
}

const rows = [];
const measure = process.argv.includes('--synthetic') ? synthetic : human;
for (const language of Object.keys(TUNING)) {
  measure(language, rows);
}
for (const rate of [16000, 8000]) {
  const subset = rows.filter((row) => row.rate === rate);
  console.log(
    rate,
    'LPC',
    mean(subset.map((r) => r.lpc)),
    'rendered',
    mean(subset.map((r) => r.rendered)),
    'tuned',
    mean(subset.map((r) => r.tuned)),
    'calibrated',
    mean(subset.map((r) => r.calibrated))
  );
}
