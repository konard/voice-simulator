/** Validate coverage before pooling edit counts. Unlicense. */
import { LANGUAGES } from './listening.mjs';

const directedPairs = LANGUAGES.flatMap((a) =>
  LANGUAGES.filter((b) => a !== b).map((b) => [`${a}-01`, `${b}-01`].join('/'))
);

function checkItems(items, ids) {
  const seen = new Set();
  for (const row of items) {
    const key = row.id ?? row.pair.join('/');
    if (
      seen.has(key) ||
      !ids.includes(key) ||
      typeof row.complete !== 'boolean' ||
      typeof row.identified !== 'boolean'
    ) {
      throw new Error(`Invalid or duplicate golden recognition row: ${key}`);
    }
    seen.add(key);
  }
  return {
    count: items.length,
    expected: ids.length,
    outputs: items.filter((row) => row.complete).length,
    right: items.filter((row) => row.identified).length,
  };
}

function pooledRate(items, name) {
  let edits = 0;
  let total = 0;
  for (const row of items) {
    const count = row[name];
    if (
      !Number.isSafeInteger(count?.edits) ||
      count.edits < 0 ||
      !Number.isSafeInteger(count?.total) ||
      count.total < 1
    ) {
      throw new Error(`Invalid golden recognition counts: ${name}`);
    }
    edits += count.edits;
    total += count.total;
  }
  return total ? edits / total : null;
}

function byLanguage(items, lang) {
  const ids = Array.from({ length: 6 }, (_, i) => `${lang}-0${i + 1}`);
  return {
    lang,
    ...checkItems(items, ids),
    per: pooledRate(items, 'per'),
    ser: pooledRate(items, 'ser'),
    wer: lang === 'zh' ? null : pooledRate(items, 'wer'),
    cer: pooledRate(items, 'cer'),
  };
}

export function goldenRecognition(source) {
  if (!source?.command) {
    return undefined;
  }
  const rows = [];
  const switches = [];
  for (const sampleRate of [8000, 16000]) {
    for (const level of ['low', 'medium', 'high']) {
      for (const input of ['batch', 'stream']) {
        const setting = { sampleRate, level, input };
        const matches = (row) =>
          row.sampleRate === sampleRate &&
          row.level === level &&
          row.input === input;
        const clips = source.rows.filter(matches);
        for (const lang of LANGUAGES) {
          rows.push({
            ...setting,
            ...byLanguage(
              clips.filter((row) => row.lang === lang),
              lang
            ),
          });
        }
        const pairs = source.switches.filter(matches);
        switches.push({ ...setting, ...checkItems(pairs, directedPairs) });
      }
    }
  }
  return { rows, switches };
}
