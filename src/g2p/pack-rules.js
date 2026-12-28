/** Productive spelling rules for the compact language packs. Unlicense. */
import { PACKS } from './language-packs.js';

const PLAIN = {
  á: 'a',
  é: 'e',
  í: 'i',
  ó: 'o',
  ú: 'u',
  â: 'ɐ',
  ê: 'e',
  ô: 'o',
  à: 'a',
  ã: 'ɐ̃',
  õ: 'õ',
  ü: 'u',
};
const VOWEL = /[aeiouáéíóúâêôàãõü]/u;

function iberianVowel(char, next, pt, final) {
  if (pt) {
    if (char === 'é') {
      return 'ɛ';
    }
    if (char === 'ó') {
      return 'ɔ';
    }
    if (final && char === 'e') {
      return 'i';
    }
    if (final && char === 'o') {
      return 'u';
    }
    if (final && char === 'a') {
      return 'ɐ';
    }
  }
  if (VOWEL.test(next) && (char === 'i' || char === 'u')) {
    return char === 'i' ? 'j' : 'w';
  }
  return PLAIN[char] ?? char;
}

function iberianDigraph(pair, following, pt) {
  const table = pt
    ? { ch: 'ʃ', nh: 'ɲ', lh: 'ʎ', rr: 'h', ss: 's' }
    : { ch: 't͡ʃ', ll: 'ʝ', rr: 'r' };
  if ((pair === 'gu' || pair === 'qu') && /[eéiíê]/u.test(following ?? '')) {
    return pair === 'gu' ? 'ɡ' : 'k';
  }
  return table[pair];
}

function iberianConsonant(word, i, pt) {
  const c = word[i];
  const next = word[i + 1] ?? '';
  const front = /[eéiíê]/u.test(next);
  const soft = 'x';
  if (c === 'r') {
    return i === 0 || /[nls]/.test(word[i - 1]) ? (pt ? 'h' : 'r') : 'ɾ';
  }
  if (pt) {
    return portugueseConsonant(c, word[i - 1], next, front);
  }
  return (
    {
      g: front ? soft : 'ɡ',
      j: soft,
      h: '',
      c: front ? 's' : 'k',
      q: 'k',
      ç: 's',
      ñ: 'ɲ',
      v: 'b',
      x: 'ks',
      z: 's',
      y: next ? 'ʝ' : 'i',
    }[c] ?? c
  );
}

function portugueseConsonant(c, prev, next, front) {
  if (c === 's' && VOWEL.test(prev ?? '') && VOWEL.test(next)) {
    return 'z';
  }
  if ((c === 'd' || c === 't') && next === 'i') {
    return c === 'd' ? 'd͡ʒ' : 't͡ʃ';
  }
  return (
    {
      g: front ? 'ʒ' : 'ɡ',
      j: 'ʒ',
      h: '',
      c: front ? 's' : 'k',
      q: 'k',
      ç: 's',
      x: 'ʃ',
      z: next ? 'z' : 's',
      l: VOWEL.test(next) ? 'l' : 'w',
    }[c] ?? c
  );
}

function addVowel(word, i, pt, state) {
  const { phones, nuclei } = state;
  const c = word[i];
  const next = word[i + 1] ?? '';
  const vowel = iberianVowel(
    c,
    next,
    pt,
    i === word.length - 1 && nuclei.length > 0
  );
  if (!['j', 'w'].includes(vowel)) {
    if (/[áéíóúâêô]/u.test(c)) {
      state.marked = nuclei.length;
    }
    nuclei.push(phones.length);
  }
  if (pt && ['ão', 'õe'].includes(c + next)) {
    phones.push(vowel, c === 'ã' ? 'w' : 'j');
    return 1;
  }
  if (
    pt &&
    /[mn]/.test(next) &&
    !/[haeiouáéíóúâêôàãõü]/u.test(word[i + 2] ?? '')
  ) {
    phones.push(`${c === 'a' ? 'ɐ' : vowel}̃`);
    return 1;
  }
  phones.push(vowel);
  return 0;
}

function iberian(word, pt) {
  const state = { phones: [], nuclei: [] };
  for (let i = 0; i < word.length; i++) {
    if (VOWEL.test(word[i])) {
      i += addVowel(word, i, pt, state);
      continue;
    }
    const digraph = iberianDigraph(word.slice(i, i + 2), word[i + 2], pt);
    const phone = digraph ?? iberianConsonant(word, i, pt);
    if (phone) {
      state.phones.push(phone);
    }
    if (digraph) {
      i++;
    }
  }
  return stressWord(word, pt, state);
}

function stressWord(word, pt, { phones, nuclei, marked }) {
  if (nuclei.length < 2) {
    return phones.join('');
  }
  const regular = pt
    ? /(?:[aeo]s?|em|ens)$/u.test(word)
    : /[aeiouns]$/u.test(word);
  const stress = marked ?? nuclei.length - (regular ? 2 : 1);
  let start = nuclei[stress];
  if (stress === 0) {
    start = 0;
  } else {
    const min = nuclei[stress - 1] + 1;
    if (start > min && ['j', 'w'].includes(phones[start - 1])) {
      start--;
    }
    if (start > min) {
      start--;
    }
    if (
      start > min &&
      /[ɾl]/u.test(phones[start]) &&
      /[bptdkɡf]/u.test(phones[start - 1])
    ) {
      start--;
    }
  }
  phones.splice(start, 0, 'ˈ');
  return phones.join('');
}

const FRENCH_GROUPS = {
  eau: 'o',
  eaux: 'o',
  ain: 'ɛ̃',
  ein: 'ɛ̃',
  au: 'o',
  ou: 'u',
  oi: 'wa',
  ai: 'ɛ',
  ei: 'ɛ',
  eu: 'ø',
  œu: 'œ',
  ch: 'ʃ',
  ph: 'f',
  gn: 'ɲ',
  qu: 'k',
  ss: 's',
  an: 'ɑ̃',
  en: 'ɑ̃',
  in: 'ɛ̃',
  on: 'ɔ̃',
  un: 'œ̃',
  am: 'ɑ̃',
  em: 'ɑ̃',
  im: 'ɛ̃',
  om: 'ɔ̃',
};
const FRENCH_LETTERS = {
  h: '',
  r: 'ʁ',
  j: 'ʒ',
  ç: 's',
  u: 'y',
  û: 'y',
  y: 'i',
  ï: 'i',
  î: 'i',
  é: 'e',
  è: 'ɛ',
  ê: 'ɛ',
  ë: 'ɛ',
  e: 'ə',
  à: 'a',
  â: 'a',
  ô: 'o',
  x: 'ks',
  z: 'z',
};
const FRENCH_VOWEL = /[aàâeéèêëiîïoôuûyœ]/u;
function frenchStop(c, next) {
  const soft = /[eiéèêy]/u.test(next);
  return c === 'g' ? (soft ? 'ʒ' : 'ɡ') : soft ? 's' : 'k';
}

function frenchGroup(stem, i) {
  for (const width of [3, 2]) {
    const key = stem.slice(i, i + width);
    if (!Object.hasOwn(FRENCH_GROUPS, key)) {
      continue;
    }
    if (!/[mn]$/.test(key) || !/[mnaeiouyéèê]/u.test(stem[i + width] ?? '')) {
      return key;
    }
  }
  return null;
}

function betweenVowels(stem, i) {
  return (
    FRENCH_VOWEL.test(stem[i - 1] ?? '') && FRENCH_VOWEL.test(stem[i + 1] ?? '')
  );
}

function frenchStem(word) {
  return word
    .replace(/(?:er|ez)$/u, 'é')
    .replace(/ge(s?)$/u, 'ʒ$1')
    .replace(/ces?$/u, 'se')
    .replace(/(?:es?|[stdxz])$/u, '');
}

function french(word) {
  const stem = frenchStem(word);
  let ipa = '';
  for (let i = 0; i < stem.length; i++) {
    const c = stem[i];
    const next = stem[i + 1] ?? '';
    const group = frenchGroup(stem, i);
    if (group) {
      ipa += FRENCH_GROUPS[group];
      i += group.length - 1;
    } else if (
      c === 'g' &&
      next === 'u' &&
      /[eiéèê]/u.test(stem[i + 2] ?? '')
    ) {
      ipa += 'ɡ';
      i++;
    } else if (c === 'g' || c === 'c') {
      ipa += frenchStop(c, next);
    } else if (c === 's' && betweenVowels(stem, i)) {
      ipa += 'z';
    } else if (c !== next || FRENCH_VOWEL.test(c)) {
      ipa += FRENCH_LETTERS[c] ?? c;
    }
  }
  return ipa;
}

const INDONESIAN = {
  ng: 'ŋ',
  ny: 'ɲ',
  sy: 'ʃ',
  kh: 'x',
  c: 't͡ʃ',
  j: 'd͡ʒ',
  g: 'ɡ',
  q: 'k',
  x: 'ks',
  y: 'j',
  e: 'ə',
  é: 'e',
  è: 'ɛ',
};
const BENGALI_VOWELS = {
  অ: 'ɔ',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ɾi',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};
const BENGALI_SIGNS = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ɾi',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
  '্': '',
};
const BENGALI_CONSONANTS = {
  ক: 'k',
  খ: 'kʰ',
  গ: 'ɡ',
  ঘ: 'ɡʱ',
  ঙ: 'ŋ',
  চ: 't͡ʃ',
  ছ: 't͡ʃʰ',
  জ: 'd͡ʒ',
  ঝ: 'd͡ʒʱ',
  ঞ: 'ɲ',
  ট: 'ʈ',
  ঠ: 'ʈʰ',
  ড: 'ɖ',
  ঢ: 'ɖʱ',
  ণ: 'n',
  ত: 't̪',
  থ: 't̪ʰ',
  দ: 'd̪',
  ধ: 'd̪ʱ',
  ন: 'n',
  প: 'p',
  ফ: 'pʰ',
  ব: 'b',
  ভ: 'bʱ',
  ম: 'm',
  য: 'd͡ʒ',
  র: 'ɾ',
  ল: 'l',
  শ: 'ʃ',
  ষ: 'ʃ',
  স: 'ʃ',
  হ: 'h',
  ড়: 'ɽ',
  ঢ়: 'ɽʱ',
  য়: 'j',
};
function bengali(word) {
  let ipa = '';
  const chars = word.match(/.\u09bc?/gu) ?? [];
  for (const [i, c] of chars.entries()) {
    const consonant = BENGALI_CONSONANTS[c];
    if (consonant) {
      const next = chars[i + 1];
      ipa += consonant;
      if (
        !Object.hasOwn(BENGALI_SIGNS, next) &&
        (next || !/[aeiouɛɔ]/u.test(ipa))
      ) {
        ipa += 'ɔ';
      }
    } else {
      ipa +=
        BENGALI_SIGNS[c] ??
        BENGALI_VOWELS[c] ??
        { 'ং': 'ŋ', 'ঁ': '̃', 'ঃ': 'h', ৎ: 't̪' }[c] ??
        '';
    }
  }
  return ipa;
}

const ARABIC = {
  ب: 'b',
  ت: 't',
  ث: 'θ',
  ج: 'd͡ʒ',
  ح: 'ħ',
  خ: 'x',
  د: 'd',
  ذ: 'ð',
  ر: 'ɾ',
  ز: 'z',
  س: 's',
  ش: 'ʃ',
  ص: 'sˤ',
  ض: 'dˤ',
  ط: 'tˤ',
  ظ: 'ðˤ',
  ع: 'ʕ',
  غ: 'ɣ',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ء: 'ʔ',
  أ: 'ʔ',
  ؤ: 'ʔ',
  ئ: 'ʔ',
  إ: 'ʔ',
  ة: 'a',
  ا: 'aː',
  آ: 'ʔaː',
  ى: 'aː',
  و: 'w',
  ي: 'j',
};
const URDU = {
  ...ARABIC,
  پ: 'p',
  ٹ: 'ʈ',
  چ: 't͡ʃ',
  ڈ: 'ɖ',
  ڑ: 'ɽ',
  ژ: 'ʒ',
  ک: 'k',
  گ: 'ɡ',
  ں: '̃',
  ہ: 'ɦ',
  ھ: 'ʰ',
  ی: 'iː',
  ے: 'eː',
  آ: 'aː',
  ت: 't̪',
  د: 'd̪',
  ص: 's',
  ث: 's',
  ذ: 'z',
  ظ: 'z',
  ض: 'z',
  ح: 'ɦ',
  ط: 't̪',
  و: 'ʋ',
};
const SHORT = {
  'َ': 'a',
  'ُ': 'u',
  'ِ': 'i',
  'ً': 'an',
  'ٌ': 'un',
  'ٍ': 'in',
  'ْ': '',
};
function consonantPair(previous, sound) {
  const vowel = /[aiueː]|̃/u;
  return (
    previous &&
    sound &&
    !vowel.test(sound) &&
    !vowel.test(previous) &&
    previous !== 'ʔ'
  );
}

function abjadLetter(table, c, next, urdu, index) {
  if (c === 'ا' && index === 0) {
    return Object.hasOwn(SHORT, next) ? '' : 'a';
  }
  if (urdu && c === 'ی' && index === 0) {
    return 'j';
  }
  const base = table[c] ?? '';
  return urdu && next === 'ھ'
    ? base + (/[bdɡɖɽʒ]/u.test(base) ? 'ʱ' : 'ʰ')
    : base;
}

function abjad(word, urdu) {
  const table = urdu ? URDU : ARABIC;
  let ipa = '';
  let previous = '';
  for (let i = 0; i < word.length; i++) {
    const c = word[i];
    const next = word[i + 1];
    if (c === 'ّ') {
      ipa += previous;
      continue;
    }
    if (Object.hasOwn(SHORT, c)) {
      const long = { 'َ': 'ا', 'ُ': 'و', 'ِ': urdu ? 'ی' : 'ي' }[c];
      ipa += SHORT[c];
      if (long && long === next) {
        ipa += 'ː';
        i++;
      }
      previous = '';
      continue;
    }
    const sound = abjadLetter(table, c, next, urdu, i);
    if (urdu && next === 'ھ') {
      i++;
    }
    if (consonantPair(previous, sound)) {
      ipa += urdu ? 'ə' : 'a';
    }
    ipa += sound;
    previous = sound;
  }
  return ipa;
}

export function packReading(lang, word) {
  const pack = PACKS[lang];
  const key = word.normalize('NFC').toLowerCase().replaceAll('’', "'");
  if (Object.hasOwn(pack.dictionary, key)) {
    return pack.dictionary[key];
  }
  if (lang === 'bn') {
    return bengali(key);
  }
  if (lang === 'ar' || lang === 'ur') {
    // Unicode normalization puts vowel marks before the doubling
    // mark. Process shadda first so the consonant is still available.
    return abjad(key.replace(/([ً-ِ])ّ/gu, 'ّ$1'), lang === 'ur');
  }
  const latin = key.replace(/[^a-záéíóúâêîôûàèïëãõüñçœ]/gu, '');
  if (lang === 'fr') {
    return french(latin);
  }
  if (lang === 'id') {
    return latin.replace(/ng|ny|sy|kh|./gu, (part) => INDONESIAN[part] ?? part);
  }
  return iberian(latin, lang === 'pt');
}
