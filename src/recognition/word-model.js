/** Shared phonotactic counts for precomputed and compact vocabularies. Unlicense. */
import { formatIpa, parseIpa } from '../ipa/parse.js';
/** The same token identity as formatIpa, with prosody omitted. */
export function decoderUnit(token) {
  return formatIpa([
    {
      ...token,
      stress: 0,
      tone: null,
      symbol: token.symbol.replace(/[ːˑ]/gu, ''),
    },
  ]).normalize('NFC');
}

export function wordModel(readings) {
  const tokens = [...readings].map((ipa) =>
    parseIpa(ipa).tokens.filter(
      ({ kind }) => kind === 'vowel' || kind === 'consonant'
    )
  );
  const symbol = decoderUnit;
  const units = [...new Set(tokens.flatMap((word) => word.map(symbol)))].sort();
  const long = [
    ...new Set(
      tokens.flatMap((word) => word.filter((phone) => phone.long).map(symbol))
    ),
  ].sort();
  const width = units.length + 1;
  const ids = new Map(units.map((unit, index) => [unit, index]));
  const counts = new Uint16Array(width ** 2);
  for (const word of tokens) {
    if (!word.length) {
      continue;
    }
    const chain = [
      units.length,
      ...word.map((phone) => ids.get(symbol(phone))),
      units.length,
    ];
    for (let i = 1; i < chain.length; i++) {
      const index = chain[i - 1] * width + chain[i];
      counts[index] = Math.min(65535, counts[index] + 1);
    }
  }
  return { units, counts, long };
}
