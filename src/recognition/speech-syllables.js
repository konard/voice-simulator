/** Onset and hiatus constraints for unspaced continuous speech. Unlicense. */
import { parseIpa } from '../ipa/parse.js';
import { DIPHTHONGS, syllabifyTokens } from '../ipa/syllables.js';

// In fast Hindi speech voiced aspiration and the central vowel can have
// almost identical spectra. Treat a run of reduced vowels as one nucleus.
// A short high vowel before another vowel can be a glide or a release.
function reduceHiatus(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t.syllabic) {
      continue;
    }
    let j = i + 1;
    while (
      tokens[j]?.syllabic &&
      ['ə', 'ɪ', 'ʊ'].includes(tokens[j].base) &&
      ['ə', 'ɪ', 'ʊ'].includes(t.base)
    ) {
      j++;
    }
    if (j - i > 1) {
      for (let k = i; k < j - 1; k++) {
        tokens[k].syllabic = false;
      }
      (tokens[i - 1]?.base === 'ɦ' ? tokens[i - 1] : tokens[i]).syllableStart =
        true;
    }
    i = j - 1;
  }
}
function hindi(tokens) {
  reduceHiatus(tokens);
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.syllabic && tokens[i - 1].syllabic) {
      t.syllableStart = true;
    }
    if (
      t.base === 's' &&
      ['k', 'p', 't', 'ʈ'].includes(tokens[i + 1]?.base) &&
      !tokens[i - 1].syllabic
    ) {
      t.syllableStart = true;
    }
  }
}

// Across words, maximal onset frequently consumes the preceding coda.
// Restrict English clusters to productive onsets, allowing sibilant
// variation before a liquid and yod after a stop.
function english(tokens) {
  const starts = [0];
  let last = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t.syllabic) {
      continue;
    }
    if (
      i === last + 1 &&
      last !== -1 &&
      !DIPHTHONGS.has(tokens[last].base + t.base)
    ) {
      starts.push(i);
    }
    if (last >= 0 && i > last + 1) {
      const cluster = tokens
        .slice(last + 1, i)
        .map((x) => (x.affricate ? x.symbol : x.base))
        .join('');
      let count = 1;
      if (/s[ptk][ɹl]$/u.test(cluster)) {
        count = 3;
      } else if (
        /(?:[ptkbdɡfθʃs][ɹl]|[ptkbdɡ]j|[ktɡ]w|s[ptk])$/u.test(cluster)
      ) {
        count = 2;
      }
      if (
        cluster.endsWith('ŋ') ||
        /(?:[mn][dtn]|[ptk]s)$/u.test(cluster) ||
        (t.base === 'ə' && /^[θf]$/u.test(cluster))
      ) {
        count = 0;
      }
      starts.push(i - count);
    }
    last = i;
  }
  return starts.map((s, i) => tokens.slice(s, starts[i + 1]));
}
function russian(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i],
      next = tokens[i + 1];
    if (next?.syllabic && t.syllabic) {
      next.syllableStart = true;
    }
    if (t.base === 't' && next?.base === 's') {
      next.syllableStart = true;
    }
    // Devoiced monosyllabic prepositions before a voiceless stop.
    if (t.base === 'f' && ['k', 'p', 't'].includes(next?.base)) {
      t.syllabic = true;
      t.syllableStart = true;
    }
  }
}

export function speechGroups(path, language) {
  const tokens = path.map(({ s }) => ({ ...parseIpa(s).tokens[0] }));
  if (language === 'hi') {
    hindi(tokens);
  }
  if (language === 'ru') {
    russian(tokens);
  }
  if (language === 'en') {
    return english(tokens);
  }
  return syllabifyTokens(tokens, { language });
}
