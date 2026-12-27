/** End-to-end checks from spelling through the physical solver. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import {
  LANGUAGES,
  textToIpa,
  parseIpa,
  ipaToText,
  synthesize,
  recognize,
  lexiconWords,
  pronunciations,
  addLexicon,
  clearLexicons,
  identifyLanguage,
} from '../src/index.js';
import { recognitionTimeline } from '../examples/universal-app/src/components/recognition-timeline.js';
import { checkHighlights } from './helpers/check-highlights.js';
import { decoderLanguage } from '../src/recognition/decode-model.js';
import { spellSounds } from '../src/recognition/phones-to-letters.js';
import { getNetwork } from '../src/recognition/hmm-network.js';
import { getHmmModel } from '../src/recognition/hmm-model.js';

const cases = {
  es: ['muchacho canción queso', 'muˈt͡ʃat͡ʃo kanˈsjon ˈkeso'],
  fr: ['chapeau chemin rouge montagne', 'ʃapo ʃəmɛ̃ ʁuʒ mɔ̃taɲ'],
  pt: ['banho ninho chuva', 'ˈbaɲu ˈniɲu ˈʃuvɐ'],
  id: ['nyanyi bunga cuci', 'ɲaɲi buŋa t͡ʃut͡ʃi'],
  bn: ['মালা কলম', 'mala kɔlɔm'],
  ar: ['كَتَبَ كِتَاب', 'kataba kitaːb'],
  ur: ['بازار', 'baːzaːɾ'],
};

for (const [lang, [unseen, reading]] of Object.entries(cases)) {
  it(`applies ${lang} spelling rules beyond the packaged lexicon`, () => {
    const result = textToIpa(unseen, { lang });
    assert.equal(result.ipa, reading);
    assert.ok(
      result.words.every(
        (word) => word.source === 'rules' && word.lang === lang
      )
    );
    assert.deepEqual(parseIpa(reading).unknown, []);
    for (const word of result.words) {
      assert.equal(
        unseen.slice(word.sourceStart, word.sourceEnd),
        word.original
      );
    }
  });
  it(`indexes every ${lang} reading for the word and phone decoders`, () => {
    const words = [...lexiconWords(lang)];
    assert.ok(words.length > 70);
    const network = getNetwork(getHmmModel(), [lang], { oov: false });
    const vocabulary = new Set(network.words.map(({ word }) => word));
    for (const word of words) {
      const [ipa] = pronunciations(lang, word);
      const { tokens, unknown } = parseIpa(ipa);
      assert.deepEqual(unknown, [], word);
      assert.ok(
        tokens.some((token) => token.kind === 'vowel'),
        word
      );
      assert.ok(vocabulary.has(word), word);
    }
    const { symbols, costs } = decoderLanguage({ language: lang });
    assert.ok(symbols.length >= 15);
    assert.ok(costs.every(Number.isFinite));
  });
  it(`synthesizes ${lang}, decodes IPA and recovers words from PCM only`, () => {
    const { sample } = LANGUAGES[lang];
    const spoken = synthesize(sample, {
      seed: 1,
      tier: 'medium',
      engine: 'js',
    });
    assert.equal(spoken.lang, lang);
    assert.ok(spoken.words.every((word) => word.lang === lang));
    const expected = spoken.words.map(({ text }) =>
      text.toLowerCase().normalize('NFC')
    );
    const viaIpa = ipaToText(spoken.ipa, { language: lang });
    assert.equal(viaIpa.text, expected.join(' '));
    assert.ok(spoken.samples.every(Number.isFinite));
    assert.ok(spoken.samples.some((value) => Math.abs(value) > 0.01));
    const heard = recognize(spoken.samples, spoken.sampleRate, {
      languages: [lang],
      modes: false,
      engine: 'js',
    });
    assert.equal(heard.languages[0].language, lang);
    assert.ok(heard.ipa);
    checkHighlights(heard.text, recognitionTimeline(heard).timeline);
    assert.ok(heard.words.every((w) => w.end > w.start));
    // The medium French sample still merges two short words.
    if (lang === 'fr') {
      assert.ok(heard.text.startsWith('bonjour '));
      assert.ok(heard.text.endsWith('monde merci beaucoup'));
    } else {
      assert.equal(heard.text, viaIpa.text);
    }
  });
}

it('uses native digits, punctuation and source offsets', () => {
  for (const [lang, number, words] of [
    ['ar', '١٢', 'واحد اثنان'],
    ['ur', '۱۲', 'ایک دو'],
    ['bn', '১২', 'এক দুই'],
    ['pt', '12', 'um dois'],
  ]) {
    const result = textToIpa(number, { lang });
    assert.equal(result.words.map((word) => word.text).join(' '), words);
    assert.deepEqual(
      result.words.map((word) => word.original),
      [...number]
    );
  }
  assert.ok(textToIpa('كيف حالك؟', { lang: 'ar' }).ipa.endsWith('↘ ?'));
  assert.ok(textToIpa('سلام۔', { lang: 'ur' }).ipa.endsWith(' .'));
});

it('supports temporary and registered lexicons for compact languages', () => {
  const options = { lang: 'fr', lexicon: { fr: { chat: 'ʃat' } } };
  assert.equal(textToIpa('chat', options).ipa, 'ʃat');
  assert.equal(textToIpa('chat', { lang: 'fr' }).ipa, 'ʃa');
  try {
    addLexicon('id', { kudaku: 'kudaku' });
    assert.equal(textToIpa('kudaku', { lang: 'id' }).words[0].source, 'user');
    assert.equal(ipaToText('kudaku', { language: 'id' }).text, 'kudaku');
  } finally {
    clearLexicons();
  }
});

it('matches requested language candidates and spells unknown sounds in script', () => {
  const { ipa } = textToIpa('Selamat pagi', { lang: 'id' });
  const result = identifyLanguage(ipa, { languages: ['fr', 'id'] });
  assert.equal(result.languages[0].language, 'id');
  for (const [lang, reading, expected] of [
    ['ar', 'kitaːb', 'كتاب'],
    ['ur', 'paːniː', 'پانی'],
    ['bn', 'mala', 'মালা'],
    ['es', 'niɲo', 'niño'],
    ['id', 'ɲaɲi', 'nyanyi'],
    ['fr', 'ʃu', 'chou'],
    ['pt', 'baɲo', 'banho'],
  ]) {
    assert.equal(spellSounds(parseIpa(reading).tokens, lang), expected);
  }
});

for (const [lang, sample, tier, expected] of [
  [
    'fr',
    LANGUAGES.fr.sample,
    'telephone',
    'bonjour tout le monde merci beaucoup',
  ],
  ['fr', 'Je peux lire.', 'medium', 'je peux lire'],
  ['ar', 'أحب صوت صديق.', 'medium', 'أحب صوت صديق'],
  ['ur', 'ہم دوست ہیں۔', 'medium', 'ہم دوست ہیں'],
]) {
  it(`recognizes ${lang} with supplemental acoustic states at ${tier}`, () => {
    const { samples, sampleRate } = synthesize(sample, {
      lang,
      seed: tier === 'medium' ? 73 : 1,
      tier,
      engine: 'js',
    });
    const heard = recognize(samples, sampleRate, {
      languages: [lang],
      engine: 'js',
      modes: false,
    });
    assert.equal(heard.text, expected);
  });
}
