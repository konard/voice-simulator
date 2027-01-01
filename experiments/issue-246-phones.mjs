import {
  DECODE_SENTENCES,
  renderDecoderText,
  DECODER_VOICES,
  plannedPhones,
} from '../tests/helpers/decoder-material.js';
import { analyzeFrames, errorRate, syllabifyTokens } from '../src/index.js';
import { alignPhones } from '../src/recognition/phone-alignment.js';
import { decodeSearch } from '../src/recognition/decode-search.js';
import {
  decoderSettings,
  segmentsOf,
  syllablesOf,
} from '../src/recognition/decode-pipeline.js';
import { decoderTemplates } from '../src/recognition/decode-model.js';
import { serialize, deserialize } from 'node:v8';
import { existsSync, writeFileSync, readFileSync } from 'node:fs';
function expected(plan, lang) {
  const words = new Map();
  const starts = new Map();
  for (const s of plan.segments) {
    if (s.token?.phoneme && !starts.has(s.token)) {
      starts.set(s.token, s.start);
      if (!words.has(s.token.word)) {
        words.set(s.token.word, []);
      }
      words.get(s.token.word).push(s.token);
    }
  }
  return [...words.values()].flatMap((word) =>
    syllabifyTokens(word, { language: lang }).map((s) => starts.get(s[0]))
  );
}
let i = 0;
for (const rate of [16000]) {
  for (const [preset, voice] of Object.entries(DECODER_VOICES)) {
    let oracle = 0,
      per = 0,
      un = 0,
      tot = 0,
      ok = 0;
    for (const [lang, texts] of Object.entries(DECODE_SENTENCES)) {
      for (const text of texts) {
        const file = process.argv[2] && `${process.argv[2]}/diag${i++}`;
        const make = () => {
          const { plan, samples } = renderDecoderText(text, voice, rate, lang);
          return {
            plan: { segments: plan.segments },
            f: analyzeFrames(samples, rate),
          };
        };
        const { plan, f } =
          file && existsSync(file) ? deserialize(readFileSync(file)) : make();
        if (file && !existsSync(file)) {
          writeFileSync(file, serialize({ plan, f }));
        }
        const phones = plannedPhones(plan);
        const ref = phones.map((p) => p.ipa);

        function read(language) {
          const settings = decoderSettings(rate, {
            voice,
            language,
            nbest: 10,
            lattice: false,
          });
          const model = settings.language;
          const prep = alignPhones(f, voice, model);
          const templates = decoderTemplates(voice, model.symbols);
          return decodeSearch(prep, model, settings).paths.map((path) =>
            segmentsOf(path, prep.times, templates, model).map((p, i) => ({
              ...p,
              raw: prep.path[i].s,
            }))
          );
        }
        const decoded = read(lang),
          parts = decoded[0];
        const errorsOf = (parts) =>
          errorRate(ref, parts.map((p) => p.ipa).join(''), 'phone').rate;
        const er = errorsOf(parts);
        oracle += Math.min(...decoded.map(errorsOf));
        un += errorsOf(read()[0]);
        per += er;
        const truth = expected(plan, lang);
        const syll = syllablesOf(
          parts,
          lang,
          parts.map((p) => ({ s: p.raw }))
        );
        const errors = truth.map((x, i) =>
          Math.round(1000 * ((syll[i]?.start ?? 99) - x))
        );
        tot += truth.length;
        ok += errors.filter((x) => Math.abs(x) <= 50).length;
        console.log(lang, er.toFixed(2), errors.join(' '));
        console.log(truth.map((x) => Math.round(x * 200)).join(' '));
        console.log(
          parts
            .map(
              ({ ipa, start, raw }) =>
                (syll.some((s) => s.start === start) ? '|' : '') +
                (ipa || '_') +
                (raw !== (ipa || '_') ? `(${raw})` : '') +
                Math.round(start * 200)
            )
            .join(' ')
        );
      }
    }
    console.log(
      'TOTAL',
      rate,
      preset,
      per / 16,
      un / 16,
      (per - oracle) / 16,
      ok,
      tot
    );
  }
}
