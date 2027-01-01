import { createElement as h, useState } from 'react';
import {
  DEFAULT_EXPORT,
  EXPORT_PRESETS,
  exportLabel,
  exportPreset,
} from '../engine/audio-export.js';

const STORAGE_KEY = 'audioExport';

function storedPreset() {
  try {
    return exportPreset(localStorage.getItem(STORAGE_KEY) ?? DEFAULT_EXPORT).id;
  } catch {
    return DEFAULT_EXPORT;
  }
}

/**
 * Audio file format menu with a download button for the last utterance.
 * @param {{t: object, disabled?: boolean, onDownload: (preset: string, includeHead: boolean) => void}} props
 */
export function ExportControls({ t, disabled, onDownload }) {
  const [preset, setPreset] = useState(storedPreset);
  const [includeHead, setIncludeHead] = useState(false);
  const choose = (id) => {
    setIncludeHead(false);
    setPreset(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Storage can be unavailable (private mode); the choice still applies.
    }
  };
  return h(
    'div',
    { className: 'export', style: { flexWrap: 'wrap' } },
    h(
      'select',
      {
        id: 'audio-export',
        'aria-label': t.audioFormat,
        title: t.audioFormat,
        disabled,
        value: preset,
        onChange: (event) => choose(event.target.value),
      },
      EXPORT_PRESETS.map((option) =>
        h(
          'option',
          { key: option.id, value: option.id },
          exportLabel(option, t)
        )
      )
    ),
    h(
      'button',
      {
        type: 'button',
        disabled,
        onClick: () => {
          onDownload(preset, includeHead);
          setIncludeHead(false);
        },
      },
      t.download
    ),
    exportPreset(preset).format === 'wav' &&
      h(
        'label',
        { className: 'toggle' },
        h('input', {
          type: 'checkbox',
          checked: includeHead,
          disabled,
          onChange: (event) => setIncludeHead(event.target.checked),
        }),
        t.includeHead
      )
  );
}
