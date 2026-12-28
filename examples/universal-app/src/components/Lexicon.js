import { createElement as h, useState, useSyncExternalStore } from 'react';
import { PACK_CODES } from '../../../../src/g2p/language-packs.js';
import {
  getLexicons,
  loadLexiconFile,
  removeLexicon,
  subscribeLexicons,
} from '../engine/user-lexicons.js';

export function useLexicons() {
  return useSyncExternalStore(subscribeLexicons, getLexicons, getLexicons);
}

export function Lexicon({ lang, locale, disabled }) {
  const dictionary = useLexicons()[lang];
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  if (!PACK_CODES.includes(lang)) {
    return null;
  }
  const ru = locale === 'ru';
  const load = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) {
      return;
    }
    setLoading(true);
    setError('');
    try {
      await loadLexiconFile(lang, file);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  };
  return h(
    'fieldset',
    { disabled: disabled || loading },
    h(
      'legend',
      null,
      ru
        ? 'Словарь для синтеза и распознавания'
        : 'Dictionary for speech and recognition'
    ),
    h(
      'label',
      { className: 'field' },
      h(
        'span',
        null,
        ru ? 'Локальный JSON на этот сеанс' : 'Local JSON for this session',
        ` · ${lang} · 64 KiB · 1–512`
      ),
      h('code', null, '{"chat":"ʃa"}'),
      h('input', {
        type: 'file',
        accept: '.json,application/json',
        onChange: load,
      })
    ),
    dictionary &&
      h(
        'button',
        {
          type: 'button',
          onClick: () => {
            setError('');
            removeLexicon(lang);
          },
        },
        ru ? 'Удалить словарь' : 'Remove dictionary',
        ` (${Object.keys(dictionary).length})`
      ),
    error && h('p', { role: 'alert', className: 'error' }, error)
  );
}
