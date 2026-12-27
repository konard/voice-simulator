import { PACK_CODES } from './language-packs.js';
import { packReading } from './pack-rules.js';
import { lexiconFor, userPronunciation } from './lexicon.js';

function pronounce(lang, word) {
  const custom = userPronunciation(lang, word);
  if (custom) {
    return { ipa: custom, source: 'user' };
  }
  const reading = lexiconFor(lang).lookup(word)?.[0];
  return reading
    ? { ipa: reading, source: 'dictionary' }
    : { ipa: packReading(lang, word), source: 'rules' };
}

export const PACK_PRONOUNCERS = Object.fromEntries(
  PACK_CODES.map((lang) => [lang, (word) => pronounce(lang, word)])
);

const MARKERS = {
  es: /^(?:hola|gracias|español|buenos|días|cómo|estás|mañana|adiós|hablar)$/u,
  fr: /^(?:bonjour|merci|français|beaucoup|bonsoir|salut|aujourd'hui|monde|parler)$/u,
  pt: /^(?:olá|obrigad[oa]|português|bom|você|amanhã|não|falar)$/u,
  id: /^(?:halo|dunia|terima|kasih|selamat|pagi|indonesia|bahasa|saya)$/u,
};

/** Conservative hints for shared scripts. Explicit language always wins. */
export function sharedScript(text, base) {
  if (base === 'ar') {
    return /[پٹچڈڑژکگںھہیے]/u.test(text) ? 'ur' : 'ar';
  }
  if (base !== 'en') {
    return base;
  }
  const words =
    String(text)
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}']+/gu) ?? [];
  let best = 'en';
  let score = 0;
  for (const [lang, marker] of Object.entries(MARKERS)) {
    const matches = words.filter((word) => marker.test(word)).length;
    if (matches > score && (matches >= 2 || words.length <= 2)) {
      score = matches;
      best = lang;
    }
  }
  return best;
}
