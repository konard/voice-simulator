/** Context for homophones in the compact French lexicon. Unlicense. */
import { pronounce } from './languages.js';

const plural =
  'les des mes tes ses nos vos leurs ces deux trois quatre cinq six sept huit neuf dix'.split(
    ' '
  );
const singular = 'un une le la mon ma ton ta son sa ce cette'.split(' ');

// A small tie-breaker, independent of corpus counts. Keep the alternative
// spellings available to n-best search. Rebuild after a dictionary edit.
export function frenchAgreement(words) {
  const known = new Set(words.map(({ word }) => word));
  const disfavored = new Map();
  function prefer(before, word, other) {
    if (
      !known.has(word) ||
      !known.has(other) ||
      pronounce(word, 'fr').ipa !== pronounce(other, 'fr').ipa
    ) {
      return;
    }
    if (!disfavored.has(other)) {
      disfavored.set(other, new Set());
    }
    for (const previous of before) {
      disfavored.get(other).add(previous);
    }
  }
  for (const word of known) {
    if (known.has(`${word}s`)) {
      prefer(plural, `${word}s`, word);
      prefer(plural, `${word}s`, `${word}e`);
      prefer(singular, word, `${word}s`);
    }
    if (known.has(`${word}e`)) {
      prefer(['une', 'la', 'ma', 'ta', 'sa', 'cette'], `${word}e`, word);
      prefer(['un', 'le', 'ce'], word, `${word}e`);
    }
  }
  prefer(['tu'], 'es', 'est');
  prefer(['tu'], 'es', 'ai');
  prefer(['il', 'elle'], 'est', 'es');
  prefer(['il', 'elle'], 'est', 'ai');
  prefer(['ils', 'elles'], 'sont', 'son');
  prefer(['le', 'un', 'mon', 'ton', 'son'], 'nom', 'non');
  const subject =
    pronounce('il', 'fr').ipa === pronounce('ils', 'fr').ipa &&
    pronounce('son', 'fr').ipa === pronounce('sont', 'fr').ipa;
  return (previous, word) => {
    // Two adjacent homophones can require resolving the first spelling too.
    if (subject && previous === 'il' && (word === 'sont' || word === 'son')) {
      return 0.001;
    }
    return disfavored.get(word)?.has(previous) ? 0.001 : 0;
  };
}
