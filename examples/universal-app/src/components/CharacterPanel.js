import { createElement as h, useEffect, useRef, useState } from 'react';
import { AirwayEditor } from './AirwayEditor.js';
import { PortraitEditor } from './PortraitEditor.js';
import { downloadModel } from '../viewer/model-download.js';
import { CharacterViewer } from '../viewer/character-viewer.js';

const FORMAT_NAMES = {
  arkit: 'ARKit',
  oculus: 'Oculus visemes',
  vrm: 'VRM vowels',
};

function describe(info, t) {
  if (!info) {
    return '';
  }
  const name = info.name === 'demo' ? t.demoCharacter : info.name;
  if (!info.format) {
    return `${name}: ${t.noMouthShapes}`;
  }
  return `${name} · ${FORMAT_NAMES[info.format]} · ${info.bound} ${t.morphTargets}`;
}

function DownloadModel({ locale, onLoad, disabled, request }) {
  const ru = locale === 'ru';
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  const download = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const { name, data } = await downloadModel(url, controller.signal);
      if (!controller.signal.aborted) {
        await onLoad(name, data, controller.signal);
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(
          ru
            ? 'Проверьте адрес HTTPS, доступ CORS и размер до 64 МБ.'
            : 'Check the HTTPS address, CORS access and 64 MB limit.'
        );
      }
    } finally {
      setBusy(false);
    }
  };
  return h(
    'details',
    null,
    h('summary', null, ru ? 'Модель по ссылке' : 'Model from URL'),
    h(
      'p',
      { className: 'hint' },
      ru
        ? 'Запрос отправляется на указанный сервер. Используйте автономную модель с разрешением автора.'
        : 'Contacts the specified server. Use a self-contained model you have permission to load.'
    ),
    h(
      'div',
      { className: 'portrait-tools' },
      h('input', {
        type: 'url',
        placeholder: 'https://…/model.glb',
        'aria-label': ru ? 'Адрес модели' : 'Model URL',
        value: url,
        onChange: (e) => setUrl(e.target.value),
        disabled: busy,
      }),
      h(
        'button',
        {
          type: 'button',
          disabled: disabled || !url,
          onClick: busy ? () => request.current.abort() : download,
        },
        busy ? (ru ? 'Отмена' : 'Cancel') : ru ? 'Загрузить' : 'Load URL'
      )
    ),
    error && h('p', { className: 'error', role: 'alert' }, error)
  );
}

/**
 * The utterance on a head-only character: the demo face, or a glTF, GLB
 * or VRM model the user loads. Its mouth follows the simulated
 * articulators through the face rig bridge.
 */
export function CharacterPanel({ simulator, head, t, onHead, locale }) {
  const request = useRef(null);
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  const headRef = useRef(head);
  headRef.current = head;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let viewer = null;
    try {
      viewer = new CharacterViewer(containerRef.current, headRef.current);
    } catch {
      setFailed(true);
      return undefined;
    }
    viewerRef.current = viewer;
    setInfo(viewer.info);
    let visible = true;
    const observer = globalThis.IntersectionObserver
      ? new globalThis.IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
        })
      : null;
    observer?.observe(containerRef.current);
    let handle = 0;
    let wasSpeaking = true;
    let current = headRef.current;
    const loop = () => {
      handle = requestAnimationFrame(loop);
      if (!visible) {
        return;
      }
      if (current !== headRef.current) {
        current = headRef.current;
        viewer.setHead(current);
      }
      const frame = simulator.frameRef.current;
      const speaking = Boolean(frame?.speaking);
      if (speaking || wasSpeaking) {
        viewer.update(speaking ? frame.state : {}, headRef.current);
      }
      wasSpeaking = speaking;
      viewer.render();
    };
    handle = requestAnimationFrame(loop);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(handle);
      viewer.dispose();
      viewerRef.current = null;
    };
  }, [simulator.frameRef]);

  const onFace = (next, portrait) => {
    request.current?.abort();
    setError('');
    setInfo(viewerRef.current?.showDemo(next, portrait) ?? null);
  };
  const load = async (name, data, signal) => {
    setError('');
    try {
      const buffer = await data;
      if (!signal.aborted && viewerRef.current) {
        const next = await viewerRef.current.load(buffer, name, signal);
        if (!signal.aborted) {
          setInfo(next);
        }
      }
    } catch (problem) {
      if (!signal.aborted) {
        setError(`${t.loadFailed}: ${problem.message}`);
      }
    }
  };
  const local = (file) => {
    if (!file) {
      return;
    }
    request.current?.abort();
    request.current = new AbortController();
    load(file.name, file.arrayBuffer(), request.current.signal);
  };

  return h(
    'section',
    {
      className: 'panel character-panel',
      'aria-labelledby': 'character-title',
    },
    h(
      'div',
      { className: 'editor-header' },
      h('h2', { id: 'character-title' }, t.character),
      h(
        'label',
        { className: 'file-button' },
        h('span', null, t.loadCharacter),
        h('input', {
          type: 'file',
          accept: '.vrm,.glb,.gltf',
          disabled: failed,
          onChange: (event) => {
            local(event.target.files?.[0]);
            event.target.value = '';
          },
        })
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => onFace(head, null),
        },
        t.demoCharacter
      )
    ),
    h('p', { className: 'hint' }, t.characterHint),
    h(
      'div',
      { className: 'character-stage' },
      h('div', { className: 'viewer', ref: containerRef }),
      failed ? h('p', { className: 'stage-note' }, t.noWebgl) : null
    ),
    h(
      'p',
      { className: 'character-status', role: 'status' },
      describe(info, t)
    ),
    h(PortraitEditor, { head, onHead, locale, onFace }),
    h(AirwayEditor, { head, onHead, locale }),
    h(DownloadModel, { locale, onLoad: load, disabled: failed, request }),
    error ? h('p', { className: 'error', role: 'alert' }, error) : null
  );
}

export function AnatomyControls({ simulator, locale }) {
  const ru = locale === 'ru';
  const modes = ru
    ? ['Голова', 'Разрез', 'Дыхательные пути', 'Артикуляторы']
    : ['Head', 'Cross section', 'Airways', 'Articulators'];
  const [section, setSection] = useState('full');
  const output = useRef(null);
  const [layers, setLayers] = useState({
    pressure: true,
    airflow: false,
    measure: false,
    grid: false,
    position: 0.5,
  });
  const { viewerRef } = simulator;
  useEffect(() => {
    // On first mount the parent installs the viewer in its effect.
    const handle = requestAnimationFrame(() => {
      viewerRef.current?.setLayers({
        ...layers,
        locale,
        output: output.current,
      });
    });
    return () => cancelAnimationFrame(handle);
  }, [layers, locale, viewerRef]);
  if (simulator.webglError) {
    return null;
  }
  return h(
    'div',
    {
      className: 'portrait-tools',
      role: 'group',
      'aria-label': ru ? 'Вид модели' : 'Anatomy view',
    },
    ['full', 'section', 'air', 'organs'].map((value, i) =>
      h(
        'button',
        {
          key: value,
          type: 'button',
          'aria-pressed': section === value,
          onClick: () => {
            setSection(value);
            simulator.viewerRef.current?.focus(value);
          },
        },
        modes[i]
      )
    ),
    [
      ['pressure', ru ? 'Давление' : 'Pressure'],
      ['airflow', ru ? 'Поток' : 'Airflow'],
      ['measure', ru ? 'Измерить' : 'Measure'],
      ['grid', ru ? 'Сетка' : 'Grid'],
    ].map(([key, label]) =>
      h(
        'button',
        {
          key,
          type: 'button',
          'aria-pressed': layers[key],
          onClick: () =>
            setLayers((current) => ({ ...current, [key]: !current[key] })),
        },
        label
      )
    ),
    layers.measure &&
      h(
        'label',
        { style: { gridColumn: '1 / -1', flexBasis: '100%' } },
        ru ? 'Сечение от гортани до губ' : 'Section from glottis to lips',
        h('input', {
          type: 'range',
          min: 0,
          max: 1,
          step: 0.01,
          value: layers.position,
          style: { width: '100%' },
          onChange: (event) => {
            const position = event.target.valueAsNumber;
            setLayers((current) => ({ ...current, position }));
          },
        })
      ),
    h('div', {
      ref: output,
      className: 'hint',
      style: {
        gridColumn: '1 / -1',
        flexBasis: '100%',
        fontVariantNumeric: 'tabular-nums',
      },
    }),
    layers.airflow &&
      h(
        'small',
        { className: 'hint', style: { gridColumn: '1 / -1' } },
        ru
          ? 'Стрелки показывают оценку стационарного потока по площади отверстий и давлению в лёгких.'
          : 'Arrows estimate steady flow from the openings and lung pressure.'
      )
  );
}
