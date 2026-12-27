/** One local JSON dictionary per compact language, kept only in memory. */
import { PACK_CODES } from '../../../../src/g2p/language-packs.js';
import { lexiconKey, withLexicon } from '../../../../src/g2p/lexicon.js';

const listeners = new Set();
let current = {};

export function subscribeLexicons(onChange) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export const getLexicons = () => current;

function publish(next) {
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

export function removeLexicon(lang) {
  const next = { ...current };
  delete next[lang];
  publish(next);
}

// Bound validation on the UI thread and the size of the worker's HMM.
// The library and CLI can handle larger or compressed dictionaries.
export async function loadLexiconFile(lang, file) {
  if (!PACK_CODES.includes(lang)) {
    throw new Error('Select a compact language first.');
  }
  if (file.size > 65536) {
    throw new Error('Maximum file size is 64 KiB.');
  }
  const data = JSON.parse(await file.text());
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Expected a JSON object of word to IPA pairs.');
  }
  const entries = Object.entries(data);
  if (!entries.length || entries.length > 512) {
    throw new Error('Use 1 to 512 entries.');
  }
  const words = new Map();
  for (const [word, ipa] of entries) {
    const key = lexiconKey(word);
    if (
      key.length > 64 ||
      !/^\p{L}[\p{L}\p{M}']*$/u.test(key) ||
      words.has(key) ||
      typeof ipa !== 'string' ||
      ipa.length > 64 ||
      /[\s{}()|]/u.test(ipa)
    ) {
      throw new Error(`Invalid or duplicate entry "${word.slice(0, 64)}".`);
    }
    words.set(key, ipa);
  }
  const dictionary = Object.fromEntries(words);
  // Use the engine's parser before replacing a valid previous selection.
  withLexicon({ [lang]: dictionary }, () => {});
  publish({ ...current, [lang]: dictionary });
}
