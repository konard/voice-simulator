import { createElement as h, memo, useEffect, useRef, useState } from 'react';
import { UiView } from '@link-foundation/ui/react';
import {
  DEFAULT_LAYOUT,
  LAYOUTS,
  PALETTES,
  WORKSPACE_LABELS,
  movePanel,
  navigationSource,
  readLayout,
} from './workspace-settings.js';

const KEY = 'voice-simulator.layout';

function initialLayout() {
  try {
    const preset = new URLSearchParams(window.location.search).get('layout');
    if (Object.hasOwn(LAYOUTS, preset)) {
      return LAYOUTS[preset];
    }
    return readLayout(JSON.parse(globalThis.localStorage.getItem(KEY)));
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function Settings({ layout, labels, update, close }) {
  const modal = useRef(null);
  useEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return h(
    'dialog',
    {
      ref: modal,
      className: 'layout-settings',
      onCancel: close,
      'aria-labelledby': 'layout-heading',
    },
    h(
      'div',
      { className: 'layout-heading' },
      h('h2', { id: 'layout-heading' }, labels.settings),
      h(
        'button',
        { type: 'button', onClick: close, 'aria-label': labels.close },
        '×'
      )
    ),
    h(
      'fieldset',
      { className: 'layout-presets' },
      h('legend', null, labels.layout),
      Object.entries(LAYOUTS).map(([name, preset]) =>
        h(
          'button',
          {
            type: 'button',
            key: name,
            onClick: () => update(preset),
          },
          labels[name]
        )
      )
    ),
    h(
      'label',
      { className: 'field' },
      labels.palette,
      h(
        'select',
        {
          value: layout.palette,
          onChange: (e) => update({ ...layout, palette: e.target.value }),
        },
        PALETTES.map((id) => h('option', { key: id, value: id }, labels[id]))
      )
    ),
    h(
      'label',
      { className: 'field' },
      `${labels.width} · ${layout.width}%`,
      h('input', {
        type: 'range',
        min: 35,
        max: 65,
        value: layout.width,
        onChange: (e) => update({ ...layout, width: e.target.valueAsNumber }),
      })
    ),
    ['compact', 'right'].map((key) =>
      h(
        'label',
        { key, className: 'toggle' },
        h('input', {
          type: 'checkbox',
          checked: layout[key],
          onChange: (e) => update({ ...layout, [key]: e.target.checked }),
        }),
        labels[key]
      )
    ),
    h('h3', null, labels.order),
    h(
      'ol',
      null,
      layout.order.map((id, index) =>
        h(
          'li',
          { key: id },
          h('span', null, labels[id]),
          [-1, 1].map((step) =>
            h(
              'button',
              {
                type: 'button',
                key: step,
                disabled:
                  index + step < 0 || index + step >= layout.order.length,
                'aria-label': `${step < 0 ? labels.up : labels.down} · ${labels[id]}`,
                onClick: () => update(movePanel(layout, id, step)),
              },
              step < 0 ? '↑' : '↓'
            )
          )
        )
      )
    ),
    h(
      'button',
      { type: 'button', onClick: () => update(DEFAULT_LAYOUT) },
      labels.reset
    )
  );
}

function showPanel(id) {
  const panel = document.getElementById(`workspace-${id}`);
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'start' });
}

// Reparse the navigation only when the layout or language changes. Audio
// meters update the rest of the workspace several times per second.
const Navigation = memo(({ layout, labels, edit }) => {
  const actions = Object.fromEntries(
    layout.order.map((id) => [id, () => showPanel(id)])
  );
  return h(
    'nav',
    { 'aria-label': labels.navigation, className: 'workspace-nav' },
    h(UiView, {
      source: navigationSource(layout, labels),
      actions: { ...actions, settings: () => edit(true) },
    })
  );
});

/** Keep the viewer and all panels mounted during navigation and reordering. */
export function Workspace({ panels, stage, locale }) {
  const [layout, setLayout] = useState(initialLayout);
  const [editing, edit] = useState(false);
  const labels = WORKSPACE_LABELS[locale];
  useEffect(() => {
    const { dataset } = document.documentElement;
    dataset.palette = layout.palette;
    return () => {
      delete dataset.palette;
    };
  }, [layout.palette]);
  const update = (next) => {
    setLayout(next);
    try {
      globalThis.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // In private browsing keep the layout for this session.
    }
  };
  return h(
    'div',
    { className: `studio${layout.compact ? ' compact' : ''}` },
    h(Navigation, { layout, labels, edit }),
    editing
      ? h(Settings, { layout, labels, update, close: () => edit(false) })
      : null,
    h(
      'div',
      {
        className: `workspace${layout.right ? ' right' : ''}`,
        style: {
          '--viewer-fr': `${layout.width}fr`,
          '--controls-fr': `${100 - layout.width}fr`,
        },
      },
      stage,
      h(
        'div',
        { className: 'workspace-panels' },
        layout.order.map((id) =>
          h(
            'div',
            {
              key: id,
              id: `workspace-${id}`,
              role: 'region',
              'aria-label': labels[id],
              tabIndex: -1,
            },
            panels[id]
          )
        )
      )
    )
  );
}
