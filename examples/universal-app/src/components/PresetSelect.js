import { createElement as h } from 'react';
import { PRESET_GROUPS } from '../voice-presets.js';

export { initialPreset } from '../voice-presets.js';

export function PresetSelect({ id = 'head-preset', preset, t, onChange }) {
  return h(
    'label',
    { className: 'seed', htmlFor: id },
    h('span', null, t.preset),
    h(
      'select',
      {
        id: 'head-preset',
        value: preset,
        onChange: (event) => onChange(event.target.value),
      },
      Object.entries(PRESET_GROUPS).map(([group, names]) =>
        h(
          'optgroup',
          { key: group, label: t.presetGroups[group] },
          names.map((name) =>
            h('option', { key: name, value: name }, t.presets[name])
          )
        )
      )
    )
  );
}
