import { createElement as h, useEffect, useRef, useState } from 'react';
import { PortraitEditor } from './PortraitEditor.js';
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

function DownloadModel({ locale, onLoad, disabled }) {
  const ru = locale === 'ru';
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const download = async () => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const address = new URL(url);
      if (
        address.protocol !== 'https:' ||
        address.username ||
        address.password
      ) {
        throw new Error();
      }
      const response = await fetch(address, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok || !response.url.startsWith('https:')) {
        throw new Error();
      }
      const reader = response.body.getReader();
      let size = 0;
      const chunks = [];
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        size += value.byteLength;
        if (size > 64_000_000) {
          await reader.cancel();
          throw new Error();
        }
        chunks.push(value);
      }
      if (!controller.signal.aborted) {
        const data = new Blob(chunks);
        await onLoad({
          name: address.pathname.split('/').at(-1) || 'model',
          arrayBuffer: () => data.arrayBuffer(),
        });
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
      viewer = new CharacterViewer(containerRef.current);
      viewer.setHead(headRef.current);
    } catch {
      setFailed(true);
      return undefined;
    }
    viewerRef.current = viewer;
    setInfo(viewer.info);
    let handle = 0;
    let wasSpeaking = true;
    const loop = () => {
      handle = requestAnimationFrame(loop);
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
      cancelAnimationFrame(handle);
      viewer.dispose();
      viewerRef.current = null;
    };
  }, [simulator.frameRef]);

  useEffect(() => {
    viewerRef.current?.setHead(head);
  }, [head]);
  const onFace = (next, portrait) => {
    setError('');
    setInfo(viewerRef.current?.showDemo(next, portrait) ?? null);
  };
  const load = async (file) => {
    if (!file || !viewerRef.current) {
      return;
    }
    setError('');
    try {
      setInfo(
        await viewerRef.current.load(await file.arrayBuffer(), file.name)
      );
    } catch (problem) {
      setError(`${t.loadFailed}: ${problem.message}`);
    }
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
            load(event.target.files?.[0]);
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
    h(DownloadModel, { locale, onLoad: load, disabled: failed }),
    error ? h('p', { className: 'error', role: 'alert' }, error) : null
  );
}

export function AnatomyControls({ simulator, locale }) {
  const ru = locale === 'ru';
  const modes = ru
    ? ['Голова', 'Разрез', 'Дыхательные пути', 'Артикуляторы']
    : ['Head', 'Cross section', 'Airways', 'Articulators'];
  const [section, setSection] = useState('full');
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
    )
  );
}
