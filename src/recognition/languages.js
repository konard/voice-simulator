/** Shared forward rules; the reverse lexicon never stores stale IPA. */
import { englishWordToIpa } from '../g2p/english.js';
import { russianWordToIpa } from '../g2p/russian.js';
import { hindiWordToIpa } from '../g2p/hindi.js';
import { chineseWordToIpa } from '../g2p/chinese.js';

import { PACK_PRONOUNCERS } from '../g2p/pack-words.js';

export const AUTO_LANGUAGES = ['en', 'ru', 'hi', 'zh'];
export const RECOGNITION_LANGUAGES = [
  ...AUTO_LANGUAGES,
  ...Object.keys(PACK_PRONOUNCERS),
];

export function pronounce(word, language) {
  switch (language) {
    case 'en':
      return englishWordToIpa(word);
    case 'ru':
      return russianWordToIpa(word);
    case 'hi':
      return hindiWordToIpa(word);
    case 'zh':
      return chineseWordToIpa(word);
    default:
      if (Object.hasOwn(PACK_PRONOUNCERS, language)) {
        return PACK_PRONOUNCERS[language](word);
      }
      throw new RangeError(`unsupported recognition language "${language}"`);
  }
}

export function checkLanguage(language) {
  if (!RECOGNITION_LANGUAGES.includes(language)) {
    throw new RangeError(`unsupported recognition language "${language}"`);
  }
}
