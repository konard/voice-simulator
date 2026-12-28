/** Approximate native spelling for an unknown sequence of sounds. Unlicense. */
const LATIN = {
  ɡ: 'g',
  ɾ: 'r',
  ʁ: 'r',
  ŋ: 'ng',
  ɲ: 'ñ',
  ʝ: 'y',
  ʎ: 'lh',
  ʃ: 'ch',
  ʒ: 'j',
  t͡ʃ: 'ch',
  d͡ʒ: 'j',
  j: 'y',
  w: 'u',
  x: 'j',
  ɐ: 'a',
  ɛ: 'e',
  ɔ: 'o',
  ə: 'e',
  ɪ: 'i',
  ʊ: 'u',
  ɑ: 'a',
  ɥ: 'u',
};
const LATIN_OVERRIDES = {
  es: { b: 'b', k: 'c' },
  pt: {
    ɲ: 'nh',
    j: 'i',
    h: 'r',
    ɐ̃: 'ã',
    õ: 'õ',
    ũ: 'um',
    ĩ: 'im',
    ẽ: 'em',
    t͡ʃ: 'ti',
    d͡ʒ: 'di',
  },
  fr: {
    y: 'u',
    u: 'ou',
    ɲ: 'gn',
    ø: 'eu',
    œ: 'eu',
    ɔ̃: 'on',
    ɑ̃: 'an',
    ɛ̃: 'in',
    œ̃: 'un',
    j: 'i',
  },
  id: { ɲ: 'ny', t͡ʃ: 'c', ʃ: 'sy', x: 'kh', w: 'w' },
};

const ARABIC = {
  a: 'ا',
  ɑ: 'ا',
  i: 'ي',
  u: 'و',
  ɪ: 'ي',
  ʊ: 'و',
  ə: 'ا',
  e: 'ي',
  o: 'و',
  b: 'ب',
  t: 'ت',
  θ: 'ث',
  d͡ʒ: 'ج',
  ħ: 'ح',
  x: 'خ',
  d: 'د',
  ð: 'ذ',
  ɾ: 'ر',
  r: 'ر',
  z: 'ز',
  s: 'س',
  ʃ: 'ش',
  sˤ: 'ص',
  dˤ: 'ض',
  tˤ: 'ط',
  ðˤ: 'ظ',
  ʕ: 'ع',
  ɣ: 'غ',
  f: 'ف',
  q: 'ق',
  k: 'ك',
  l: 'ل',
  m: 'م',
  n: 'ن',
  h: 'ه',
  ʔ: 'ء',
  w: 'و',
  j: 'ي',
};
const URDU = {
  ...ARABIC,
  i: 'ی',
  ɪ: 'ی',
  j: 'ی',
  e: 'ے',
  ɛ: 'ے',
  ɔ: 'و',
  p: 'پ',
  ʈ: 'ٹ',
  t͡ʃ: 'چ',
  ɖ: 'ڈ',
  ɽ: 'ڑ',
  ʒ: 'ژ',
  k: 'ک',
  ɡ: 'گ',
  t̪: 'ت',
  d̪: 'د',
  ɦ: 'ہ',
  h: 'ہ',
  ʋ: 'و',
};
const BENGALI = {
  k: 'ক',
  kʰ: 'খ',
  ɡ: 'গ',
  ɡʱ: 'ঘ',
  ŋ: 'ং',
  t͡ʃ: 'চ',
  t͡ʃʰ: 'ছ',
  d͡ʒ: 'জ',
  d͡ʒʱ: 'ঝ',
  ɲ: 'ঞ',
  ʈ: 'ট',
  ʈʰ: 'ঠ',
  ɖ: 'ড',
  ɖʱ: 'ঢ',
  t̪: 'ত',
  t̪ʰ: 'থ',
  d̪: 'দ',
  d̪ʱ: 'ধ',
  n: 'ন',
  p: 'প',
  pʰ: 'ফ',
  b: 'ব',
  bʱ: 'ভ',
  m: 'ম',
  ɾ: 'র',
  ɽ: 'ড়',
  l: 'ল',
  ʃ: 'শ',
  h: 'হ',
  j: 'য়',
};
const INITIAL = { a: 'আ', i: 'ই', u: 'উ', e: 'এ', ɛ: 'এ', ɔ: 'অ', o: 'ও' };
const MEDIAL = { a: 'া', i: 'ি', u: 'ু', e: 'ে', ɛ: 'ে', ɔ: '', o: 'ো' };

function bengali(tokens) {
  let result = '';
  let consonant = false;
  for (const token of tokens) {
    if (token.kind === 'vowel') {
      result += (consonant ? MEDIAL : INITIAL)[token.base] ?? '';
      if (token.symbol.includes('̃')) {
        result += 'ঁ';
      }
      consonant = false;
    } else {
      if (consonant) {
        result += '্';
      }
      result += BENGALI[token.symbol] ?? BENGALI[token.base] ?? '';
      consonant = token.symbol !== 'ŋ';
    }
  }
  return result;
}

function abjad(tokens, urdu) {
  const letters = urdu ? URDU : ARABIC;
  return tokens
    .map(({ symbol, base, kind }, i) => {
      if (
        kind === 'vowel' &&
        i > 0 &&
        !symbol.includes('ː') &&
        tokens.length > 1
      ) {
        return '';
      }
      let value = letters[symbol] ?? letters[base] ?? '';
      if (urdu && /[ʰʱ]/u.test(symbol)) {
        value += 'ھ';
      }
      if (urdu && symbol.includes('̃')) {
        value += 'ں';
      }
      return value;
    })
    .join('');
}

export function packSpelling(tokens, language) {
  if (language === 'bn') {
    return bengali(tokens);
  }
  if (language === 'ar' || language === 'ur') {
    return abjad(tokens, language === 'ur');
  }
  const overrides = LATIN_OVERRIDES[language];
  return tokens
    .map(
      ({ symbol, base }) =>
        overrides[symbol] ??
        overrides[base] ??
        LATIN[symbol] ??
        LATIN[base] ??
        base
    )
    .join('');
}
