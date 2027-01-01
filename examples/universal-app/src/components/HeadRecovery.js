import { createElement as h, useEffect, useRef, useState } from 'react';

import { LANGUAGES } from '../../../../src/g2p/index.js';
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
        maxLength: key === 'transcript' ? 2000 : 100,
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
      !recipe.transcript.trim() &&
        h(
          'label',
          { className: 'toggle' },
          h('input', {
            type: 'checkbox',
            checked: recipe.presetOnly,
            onChange: (event) =>
              update({ ...recipe, presetOnly: event.target.checked }),
          }),
          labels.presetOnly
        ),
      h(
        'label',
        { className: 'toggle' },
        h('input', {
          type: 'checkbox',
          checked: recipe.allPresets,
          onChange: (event) =>
            update({ ...recipe, allPresets: event.target.checked }),
        }),
        labels.allPresets
      ),
      h(
        'label',
        { className: 'field' },
        t.language,
        h(
          'select',
          {
            value: recipe.lang,
            onChange: (event) =>
              update({ ...recipe, lang: event.target.value }),
          },
          Object.values(LANGUAGES).map(({ code, native }) =>
            h('option', { key: code, value: code }, native)
          )
        )
      ),
      h(
        'label',
        { className: 'field' },
        t.voiceSettings.physics,
        h(
          'select',
          {
            value: recipe.physics,
            onChange: (event) =>
              update({ ...recipe, physics: event.target.value }),
          },
          ['continuous', 'classic'].map((model) =>
            h('option', { key: model, value: model }, t.voiceSettings[model])
          )
        )
      ),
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

function recoveryStatus(t, { method, preset, assumed }) {
  const labels = t.headRecovery;
  if (method === 'waveform' || method === 'template') {
    return `${labels[method]} · ${t.presets[preset]}`;
  }
  if (method === 'estimate') {
    return `${labels.estimate} · ${assumed.length}`;
  }
  return labels[method];
}

export function HeadRecovery({ t, onHead }) {
  const labels = t.headRecovery;
  const [allowed, setAllowed] = useState(false);
  const [ignoreSettings, setIgnoreSettings] = useState(false);
  const [status, setStatus] = useState({});
  const [recipe, setRecipe] = useState({
    transcript: '',
    seed: '',
    ipa: false,
    tier: 'wideband',
    lang: 'en',
    physics: 'continuous',
    allPresets: false,
    presetOnly: false,
  });
  const active = useRef(null);
  useEffect(() => () => active.current?.terminate(), []);
  const busy = status.method === 'busy';
  function cancel() {
    active.current?.terminate();
    active.current = null;
    setStatus({});
  }
  function load(file) {
    if (!allowed || !file || busy) {
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      setStatus({ method: 'invalid' });
      return;
    }
    setStatus({ method: 'busy' });
    const finish = ({ head, method, assumed, preset }) => {
      active.current?.terminate();
      active.current = null;
      if (head) {
        // Both simulator searches return a complete preset. An open-ended
        // statistical fit or tagged head is a custom voice.
        const named = method === 'waveform' || method === 'template';
        onHead(head, {
          preset: named ? preset : 'any',
          seed: named ? recipe.seed : '',
        });
      }
      setStatus({ method, preset, assumed });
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
    busy && h('button', { type: 'button', onClick: cancel }, t.cancel),
    h('p', { role: 'status' }, recoveryStatus(t, status))
  );
}
