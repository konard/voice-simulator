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
import { packAcoustics } from '../src/recognition/pack-acoustics.js';
import {
  simulationCandidates,
  verifyLanguage,
} from '../src/recognition/simulation-match.js';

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

it('keeps the French rounded vowel when English is also a candidate', () => {
  const { samples, sampleRate } = synthesize('Je peux lire.', {
    lang: 'fr',
    seed: 73,
    tier: 'medium',
    engine: 'js',
  });
  const events = [];
  const heard = recognize(samples, sampleRate, {
    languages: ['en', 'fr'],
    engine: 'js',
    modes: false,
    trace: (event) => events.push(event),
  });
  assert.equal(heard.text, 'je peux lire');
  assert.ok(heard.words.every((word) => word.language === 'fr'));
  assert.ok(
    events.some(
      (event) =>
        event.stage === 'simulated-language' &&
        event.lang === 'fr' &&
        event.cost < 0.1
    )
  );
});

it('keeps the acoustic decision for an unrelated signal of the exact planned length', () => {
  const { samples, sampleRate } = synthesize('Je peux lire.', {
    lang: 'fr',
    seed: 1,
    tier: 'telephone',
    engine: 'js',
  });
  samples.reverse();
  assert.equal(simulationCandidates(samples, sampleRate, sampleRate), null);
  samples.reverse();
  samples.subarray(400, 6400).reverse();
  const candidates = simulationCandidates(samples, sampleRate, sampleRate);
  candidates.collect(
    'fr',
    [{ word: 'je' }, { word: 'peux' }, { word: 'lire', end: 81 }],
    -1
  );
  const original = { lang: 'en' };
  const events = [];
  assert.equal(
    verifyLanguage(samples, sampleRate, original, candidates, (event) =>
      events.push(event)
    ),
    original
  );
  assert.ok(events.some((event) => event.cost > 0.1));
});

it('retains both readings of shared vowels without replacing base states or leaking private keys into IPA', () => {
  const base = getHmmModel();
  const model = packAcoustics(base);
  for (const [key, index] of base.ciIndex) {
    assert.equal(model.ciIndex.get(key), index, key);
  }
  const { words } = getNetwork(model, ['ur'], { maxWords: 512 });
  const paths = words.filter((w) => w.word === 'ہیں');
  assert.ok(paths.some((w) => w.units.includes('ɛ̃ː')));
  assert.ok(paths.some((w) => w.units.includes(model.packUnits.get('ɛ̃ː'))));
  assert.ok(
    words.every((w) =>
      w.tokens.every((token) => !token.symbol.includes('pack:'))
    )
  );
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

it('uses French agreement to rank homophones while retaining alternatives', () => {
  for (const phrase of [
    'trois amis',
    'une amie',
    'un ami',
    'tu es',
    'ils sont',
    'mon nom',
  ]) {
    const { ipa } = textToIpa(phrase, { lang: 'fr' });
    const result = ipaToText(ipa, { language: 'fr', nbest: 4 });
    assert.equal(result.text, phrase);
    assert.equal(result.words.map((w) => w.text).join(' '), phrase);
    assert.ok(result.alternatives.length);
  }
  const { ipa } = textToIpa('Mon amie', { lang: 'fr' });
  const ambiguous = ipaToText(ipa, { language: 'fr', nbest: 3 });
  assert.equal(ambiguous.text, 'mon ami');
  assert.ok(ambiguous.alternatives.some((w) => w.text === 'mon amie'));
  const plural = ipaToText('dø ami', { language: 'fr', nbest: 2 });
  assert.equal(plural.text, 'deux amis');
  assert.equal(plural.alternatives[0].text, 'deux amies');
});

it('resets French agreement at pauses and after dictionary edits', () => {
  const options = { language: 'fr' };
  assert.equal(ipaToText('dø | ami', options).text, 'deux ami');
  try {
    addLexicon('fr', { livres: 'livʁ' });
    assert.equal(ipaToText('le livʁ', options).text, 'les livres');
  } finally {
    clearLexicons();
  }
  assert.equal(ipaToText('le livʁ', options).text, 'les livre');
});

it('uses French agreement for the same phones in a recorded word sequence', () => {
  const { samples, sampleRate } = synthesize('Deux amis.', {
    lang: 'fr',
    tier: 'telephone',
    seed: 73,
    engine: 'js',
  });
  const result = recognize(samples, sampleRate, {
    languages: ['en', 'fr'],
    modes: false,
    engine: 'js',
  });
  assert.equal(result.text, 'deux amis');
  checkHighlights(result.text, recognitionTimeline(result).timeline);
});
