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
const tier = process.argv[2] ?? 'medium';
for (const lang of PACK_CODES) {
  for (const [kind, sample] of [
    ['app', LANGUAGES[lang].sample],
    ['additional', additional[lang]],
  ]) {
    const { ipa, words } = textToIpa(sample, { lang });
    const expected = words
      .map(({ text }) => text.toLowerCase().normalize('NFC'))
      .join(' ');
    const { sampleRate, samples } = synthesize(sample, {
      lang,
      seed: 1,
      tier,
      engine: 'js',
    });
    const heard = recognize(samples, sampleRate, {
      languages: [lang],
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
