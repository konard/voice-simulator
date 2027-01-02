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
 * @param {{t: object, take?: number, disabled?: boolean, onDownload: (preset: string, includeHead: boolean) => void}} props
 */
export function ExportControls({ t, take, disabled, onDownload }) {
  const [preset, setPreset] = useState(storedPreset);
  // The file format persists across takes. Permission to include the
  // underlying voice parameters belongs to a single recording.
  const [taggedTake, setTaggedTake] = useState(null);
  const includeHead = take !== undefined && take === taggedTake;
  const choose = (id) => {
    setTaggedTake(null);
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
          setTaggedTake(null);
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
          disabled: disabled || take === undefined,
          onChange: (event) =>
            setTaggedTake(event.target.checked ? take : null),
        }),
        t.includeHead
      )
  );
}
