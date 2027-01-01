import { createElement as h, useEffect, useRef, useState } from 'react';

import { AUDIO_TIERS } from '../../../../src/perf/lod.js';

function Recipe({ t, recipe, update, busy }) {
  const labels = t.headRecovery;
  const input = (key, label) =>
    h(
      'label',
      { className: 'field' },
      label,
      h('input', {
        type: 'text',
        maxLength: 100,
        value: recipe[key],
        onChange: (event) => update({ ...recipe, [key]: event.target.value }),
      })
    );
  return h(
    'details',
    null,
    h('summary', null, labels.recipe),
    h(
      'fieldset',
      { disabled: busy },
      h('p', null, labels.recipeHint),
      input('transcript', labels.transcript),
      h(
        'label',
        { className: 'toggle' },
        h('input', {
          type: 'checkbox',
          checked: recipe.ipa,
          onChange: (event) => update({ ...recipe, ipa: event.target.checked }),
        }),
        t.ipa
      ),
      input('seed', t.seed),
      h(
        'label',
        { className: 'field' },
        t.quality,
        h(
          'select',
          {
            value: recipe.tier,
            onChange: (event) =>
              update({ ...recipe, tier: event.target.value }),
          },
          AUDIO_TIERS.filter((tier) => tier.solver === 'waveguide').map(
            ({ name }) => h('option', { key: name, value: name }, name)
          )
        )
      )
    )
  );
}

export function HeadRecovery({ t, onHead }) {
  const labels = t.headRecovery;
  const [allowed, setAllowed] = useState(false);
  const [ignoreSettings, setIgnoreSettings] = useState(false);
  const [status, setStatus] = useState('');
  const [recipe, setRecipe] = useState({
    transcript: '',
    seed: '',
    ipa: false,
    tier: 'wideband',
  });
  const active = useRef(null);
  useEffect(() => () => active.current?.terminate(), []);
  const busy = status === labels.busy;
  function load(file) {
    if (!allowed || !file || busy) {
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      setStatus(labels.invalid);
      return;
    }
    setStatus(labels.busy);
    const finish = ({ head, method, assumed, preset }) => {
      active.current?.terminate();
      active.current = null;
      if (head) {
        onHead(head);
      }
      setStatus(
        method === 'waveform'
          ? `${labels.waveform} · ${t.presets[preset]}`
          : method === 'estimate'
            ? `${labels.estimate} · ${assumed.length}`
            : labels[method]
      );
    };
    try {
      const worker = new Worker(
        new URL('../engine/head-recovery-worker.js', import.meta.url),
        { type: 'module' }
      );
      active.current = worker;
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = () => finish({ method: 'invalid' });
      worker.postMessage({ file, ignoreSettings, recipe });
    } catch {
      finish({ method: 'invalid' });
    }
  }
  const toggle = (text, value, update) =>
    h(
      'label',
      { className: 'toggle' },
      h('input', {
        type: 'checkbox',
        disabled: busy,
        checked: value,
        onChange: (event) => update(event.target.checked),
      }),
      text
    );
  return h(
    'details',
    null,
    h('summary', null, labels.title),
    h('p', null, labels.hint),
    toggle(t.copyConsent, allowed, setAllowed),
    toggle(labels.ignore, ignoreSettings, setIgnoreSettings),
    h(Recipe, { t, recipe, update: setRecipe, busy }),
    h('input', {
      type: 'file',
      'aria-label': labels.title,
      accept: '.wav,audio/wav',
      disabled: !allowed || busy,
      onChange: (event) => {
        load(event.target.files?.[0]);
        event.target.value = '';
      },
    }),
    h('p', { role: 'status' }, status)
  );
}
