/** Generated speech only. No source text is passed to the recognizer. Unlicense. */
import { LANGUAGES, textToIpa } from '../src/g2p/index.js';
import { PACK_CODES } from '../src/g2p/language-packs.js';
import { ipaToText } from '../src/recognition/ipa-to-text.js';
import { synthesize } from '../src/synthesize.js';
import { recognize } from '../src/recognition/recognizer.js';

const additional = {
  es: 'Buenos días amigos.',
  fr: 'Je veux du café.',
  pt: 'Muito obrigado.',
  id: 'Terima kasih banyak.',
  ar: 'أنا أحب العربية.',
  ur: 'میں ٹھیک ہوں۔',
  bn: 'আমি বাংলা বলি।',
};
const controls = {
  fr: [
    'Deux amis.',
    'Mon ami est ici.',
    'Bonjour les amis.',
    'Je peux lire.',
    'Tu veux du pain.',
    'Une belle maison.',
    'Le livre est sur la porte.',
    'Merci pour le café.',
  ],
  ar: [
    'أحب صوت صديق.',
    'صباح الخير صديق.',
    'نحن هنا.',
    'كيف حالك اليوم؟',
    'أسمع الصوت.',
    'هل هذا بيت كبير؟',
  ],
  ur: ['آپ کہاں ہیں؟', 'ہم دوست ہیں۔', 'یہ کتاب ہے۔', 'میں یہاں ہوں۔'],
  bn: ['আমি কথা বলি।', 'আমি ভালো আছি।', 'তুমি কেমন আছ?', 'আমার বই।'],
};
const tier = process.argv[2] ?? 'medium';
const extended = process.argv.includes('--controls');
const withEnglish = process.argv.includes('--with-en');
for (const lang of PACK_CODES) {
  const languages = withEnglish ? ['en', lang] : [lang];
  const phrases = extended
    ? (controls[lang] ?? []).map((text) => ['control', text])
    : [
        ['app', LANGUAGES[lang].sample],
        ['additional', additional[lang]],
      ];
  for (const [kind, sample] of phrases) {
    const { ipa, words } = textToIpa(sample, { lang });
    const expected = words
      .map(({ text }) => text.toLowerCase().normalize('NFC'))
      .join(' ');
    const { sampleRate, samples } = synthesize(sample, {
      lang,
      seed: extended ? 73 : 1,
      tier,
      engine: 'js',
    });
    const heard = recognize(samples, sampleRate, {
      languages,
      engine: 'js',
      modes: false,
    });
    const viaIpa = ipaToText(ipa, { language: lang }).text;
    const rms = Math.sqrt(
      samples.reduce((sum, value) => sum + value * value, 0) / samples.length
    );
    console.log(
      JSON.stringify({
        lang,
        languages,
        kind,
        tier,
        sample,
        ipa,
        expected,
        viaIpa,
        heard: heard.text,
        exactIpa: viaIpa === expected,
        exactAudio: heard.text === expected,
        rms,
        peak: samples.reduce(
          (peak, value) => Math.max(peak, Math.abs(value)),
          0
        ),
      })
    );
  }
}
