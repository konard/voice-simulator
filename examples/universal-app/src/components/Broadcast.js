import {
  createElement as h,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { download } from '../download.js';
import {
  attachMeter,
  drawSignal,
  drawSource,
  layoutBoxes,
  recordScene,
} from '../engine/broadcast.js';
import './broadcast.css';

const en = {
  title: 'Recording & live video',
  blocked:
    'Confirm permission to use the copied voice before recording or streaming.',
  hint: 'Start recording, then play the voice in a sound mode. Includes simulator audio and any enabled cameras. No microphone. Keep this tab visible. Closing this panel stops capture.',
  aspect: 'Frame',
  fps: 'Frames per second',
  slots: 'Camera slots',
  camera: 'Camera',
  off: 'Empty',
  front: 'Front / default',
  rear: 'Rear',
  size: 'Camera size',
  layout: 'Camera position',
  start: 'Left / top',
  end: 'Right / bottom',
  inset: 'Lower corner',
  image: 'Stage',
  head: '3D head',
  both: 'Head + waveform',
  wave: 'Waveform',
  spectrum: 'Spectrum',
  bg: 'Background',
  ink: 'Signal color',
  speak: 'Play voice',
  startClip: 'Record video',
  stop: 'Stop recording',
  waiting: 'Preparing…',
  finishing: 'Saving…',
  save: 'Download',
  share: 'Share',
  clear: 'Discard clip',
  obs: 'Open clean window',
  close: 'Close clean window',
  obsHint:
    'For live streaming, capture the clean window and the simulator’s application audio in OBS. Publish from OBS.',
  cameraError:
    'Camera unavailable. Check permissions and try a different device.',
  recordError:
    'Could not complete recording. Check browser support for canvas capture and MediaRecorder.',
  popupError: 'Allow pop-ups to open the clean window.',
  shareError: 'Sharing failed. Download the clip to share it manually.',
};
const ru = {
  title: 'Запись и трансляция',
  blocked:
    'Подтвердите право использовать скопированный голос для записи или трансляции.',
  hint: 'Начните запись и запустите воспроизведение в режиме со звуком. Записываются звук симулятора и видео включённых камер без микрофона. Оставьте вкладку видимой. Закрытие панели останавливает запись и отключает камеры.',
  aspect: 'Кадр',
  fps: 'Кадров в секунду',
  slots: 'Места для камер',
  camera: 'Камера',
  off: 'Пусто',
  front: 'Передняя / основная',
  rear: 'Задняя',
  size: 'Размер камеры',
  layout: 'Положение камер',
  start: 'Слева / сверху',
  end: 'Справа / снизу',
  inset: 'Нижний угол',
  image: 'Сцена',
  head: '3D-голова',
  both: 'Голова и осциллограмма',
  wave: 'Осциллограмма',
  spectrum: 'Спектр',
  bg: 'Фон',
  ink: 'Цвет сигнала',
  speak: 'Озвучить',
  startClip: 'Записать видео',
  stop: 'Остановить запись',
  waiting: 'Подготовка…',
  finishing: 'Сохранение…',
  save: 'Скачать',
  share: 'Поделиться',
  clear: 'Удалить запись',
  obs: 'Окно трансляции',
  close: 'Закрыть окно трансляции',
  obsHint:
    'Для прямого эфира захватите окно трансляции и звук приложения симулятора в OBS. Запустите эфир из OBS.',
  cameraError:
    'Камера недоступна. Проверьте разрешения или выберите другое устройство.',
  recordError:
    'Не удалось завершить запись. Проверьте поддержку захвата холста и MediaRecorder в браузере.',
  popupError: 'Разрешите всплывающие окна для трансляции.',
  shareError: 'Не удалось поделиться. Скачайте видео и отправьте его вручную.',
};

const frames = {
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [1080, 1080],
};
const defaults = {
  aspect: '16:9',
  fps: 30,
  slots: 1,
  layout: 'end',
  size: 32,
  image: 'both',
  bg: '#142729',
  ink: '#85edd3',
};

function select(title, value, options, change, disabled = false) {
  return h(
    'label',
    null,
    title,
    h(
      'select',
      { value, disabled, onChange: (e) => change(e.target.value) },
      options.map(([id, name]) => h('option', { key: id, value: id }, name))
    )
  );
}

function Camera({ index, videos, t, devices, setDevices }) {
  const [choice, setChoice] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!choice) {
      return;
    }
    let disposed = false;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    function release() {
      for (const track of video.srcObject?.getTracks() ?? []) {
        track.stop();
      }
      video.srcObject = null;
      videos.current[index] = null;
    }
    function fail() {
      if (!disposed) {
        setError(true);
        setChoice('');
      }
    }
    async function start() {
      const constraints = ['user', 'environment'].includes(choice)
        ? { facingMode: choice }
        : { deviceId: { exact: choice } };
      const stream = await navigator.mediaDevices.getUserMedia({
        video: constraints,
        audio: false,
      });
      if (disposed) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      video.srcObject = stream;
      stream.getVideoTracks()[0].onended = fail;
      await video.play();
      if (disposed) {
        return;
      }
      videos.current[index] = video;
      try {
        const inputs = await navigator.mediaDevices.enumerateDevices();
        if (!disposed) {
          setDevices(
            inputs.filter((d) => d.kind === 'videoinput' && d.deviceId)
          );
        }
      } catch {
        /* Facing mode remains available. */
      }
    }
    start().catch(fail);
    return () => {
      disposed = true;
      release();
    };
  }, [choice, index, videos, setDevices]);
  const options = [
    ['', t.off],
    ['user', t.front],
    ['environment', t.rear],
    ...devices.map((d, i) => [d.deviceId, d.label || `${t.camera} ${i + 1}`]),
  ];
  return h(
    'div',
    null,
    select(`${t.camera} ${index + 1}`, choice, options, (v) => {
      setError(false);
      setChoice(v);
    }),
    error && h('small', { role: 'alert' }, t.cameraError)
  );
}

function drawStage(ctx, options, head, meter, box) {
  const [x, y, w, h] = box;
  const { image, ink } = options;
  if (image === 'head' || image === 'both') {
    drawSource(ctx, head, [x, y, w, image === 'head' ? h : h * 0.8]);
  }
  if (image !== 'head') {
    const top = image === 'both' ? 0.8 : 0.1;
    drawSignal(
      ctx,
      meter,
      image,
      [x + w * 0.05, y + h * top, w * 0.9, h * (image === 'both' ? 0.16 : 0.8)],
      ink
    );
  }
}

function paint(canvas, options, head, videos, meter) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const { layout, slots, size, bg, ink } = options;
  const [stage, ...boxes] = layoutBoxes(
    width,
    height,
    layout,
    slots,
    size / 100
  );
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawStage(ctx, options, head, meter, stage);
  boxes.forEach(([x, y, w, h], i) => {
    const box = [x + 6, y + 6, w - 12, h - 12];
    ctx.fillStyle = '#10181b';
    ctx.fillRect(...box);
    drawSource(ctx, videos[i], box, true);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(...box);
  });
}

// WebGL may discard its buffer after presentation. Copy only completed
// head frames synchronously, then reuse the last one while the viewer idles.
function useScene({
  viewerRef,
  engineRef,
  canvas,
  options,
  videos,
  popup,
  close,
}) {
  const head = useRef(null);
  useEffect(() => {
    if (options.image !== 'head' && options.image !== 'both') {
      return;
    }
    const viewer = viewerRef.current;
    if (!viewer) {
      return;
    }
    head.current ??= document.createElement('canvas');
    const target = head.current;
    viewer.onBroadcastFrame = (source, overlay) => {
      if (!source.width || !source.height) {
        return;
      }
      if (target.width !== source.width || target.height !== source.height) {
        target.width = source.width;
        target.height = source.height;
      }
      const ctx = target.getContext('2d');
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(source, 0, 0);
      if (overlay?.width && overlay.height) {
        ctx.drawImage(overlay, 0, 0, target.width, target.height);
      }
    };
    viewer.dirty = true;
    return () => {
      delete viewer.onBroadcastFrame;
    };
  }, [viewerRef, options.image]);
  useEffect(() => {
    let id,
      output,
      meter,
      previous = -Infinity;
    const tick = (now) => {
      id = requestAnimationFrame(tick);
      const interval = 1000 / options.fps;
      if (now - previous < interval - 1) {
        return;
      }
      previous = now - previous > 2 * interval ? now : previous + interval;
      const next = engineRef.current?.player.output;
      if (next !== output) {
        meter?.release();
        output = next;
        meter = next && attachMeter(next);
      }
      const source = canvas.current;
      paint(source, options, head.current, videos.current, meter);
      if (popup) {
        if (popup.window.closed) {
          close(null);
          return;
        }
        const target = popup.canvas;
        if (target.width !== source.width || target.height !== source.height) {
          target.width = source.width;
          target.height = source.height;
        }
        target.getContext('2d').drawImage(source, 0, 0);
      }
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      meter?.release();
    };
  }, [engineRef, options, canvas, videos, popup, close]);
}

function button(name, onClick, disabled = false) {
  return h('button', { type: 'button', onClick, disabled }, name);
}

function Clip({ file, t }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  const files = [file];
  async function share() {
    try {
      await navigator.share({ files });
    } catch (e) {
      if (e.name !== 'AbortError') {
        setError(true);
      }
    }
  }
  return h(
    'div',
    null,
    h('video', { src: url, controls: true, playsInline: true }),
    h(
      'div',
      { className: 'row' },
      button(`${t.save} · ${file.name}`, () => download(file, file.name)),
      navigator.canShare?.({ files }) && button(t.share, share)
    ),
    error && h('small', { role: 'alert' }, t.shareError)
  );
}

function openOutput(setPopup, setError) {
  const win = window.open('', '_blank', 'popup,width=960,height=640');
  if (!win) {
    setError('popupError');
    return;
  }
  win.document.title = 'Voice Simulator · OBS';
  const target = win.document.createElement('canvas');
  win.document.body.style.cssText = 'margin:0;background:black';
  target.style.cssText =
    'display:block;width:100vw;height:100vh;object-fit:contain';
  win.document.body.append(target);
  setPopup({ window: win, canvas: target });
  setError('');
}

function Scene({
  engineRef,
  viewerRef,
  onSpeak,
  hasClip,
  t,
  options,
  setOptions,
  setFile,
  busy,
  setBusy,
  setError,
}) {
  const canvas = useRef(null);
  const videos = useRef([]);
  const [devices, setDevices] = useState([]);
  const [popup, setPopup] = useState(null);
  const stop = useRef(null);
  const [width, height] = frames[options.aspect];
  useScene({
    viewerRef,
    engineRef,
    canvas,
    options,
    videos,
    popup,
    close: setPopup,
  });
  useLayoutEffect(() => () => popup?.window.close(), [popup]);
  useLayoutEffect(
    () => () => {
      if (stop.current) {
        setBusy('finishing');
        stop.current();
      }
    },
    [setBusy]
  );
  async function record() {
    setError('');
    setBusy('waiting');
    const source = canvas.current;
    try {
      const player = engineRef.current.player;
      await player.unlock();
      if (source !== canvas.current) {
        setBusy('');
        return;
      }
      stop.current = recordScene(
        source,
        player,
        options.fps,
        (blob, failed) => {
          stop.current = null;
          setBusy('');
          if (failed) {
            setError('recordError');
          }
          if (blob) {
            setFile(
              new globalThis.File([blob], `voice.${blob.type.split('/')[1]}`, {
                type: blob.type,
              })
            );
          }
        }
      );
      setBusy('stop');
    } catch {
      setError('recordError');
      setBusy('');
    }
  }
  const update = (key, value) =>
    setOptions((prev) => ({ ...prev, [key]: value }));
  const menu = (key, values, locked = false) =>
    select(
      t[key],
      options[key],
      values.map((value) => [value, t[value] ?? value]),
      (v) => update(key, typeof options[key] === 'number' ? Number(v) : v),
      locked && Boolean(busy)
    );
  return h(
    'div',
    { className: 'broadcast-body' },
    h('small', null, t.hint),
    h('canvas', { ref: canvas, width, height, 'aria-label': t.image }),
    h(
      'div',
      { className: 'row' },
      !hasClip &&
        button(
          t[busy] ?? t.startClip,
          busy
            ? () => {
                setBusy('finishing');
                stop.current();
              }
            : record,
          Boolean(busy && busy !== 'stop')
        ),
      button(t.speak, () => onSpeak(), busy === 'waiting'),
      button(
        popup ? t.close : t.obs,
        popup ? () => setPopup(null) : () => openOutput(setPopup, setError)
      )
    ),
    h('small', null, t.obsHint),
    h(
      'div',
      { className: 'broadcast-options' },
      menu('aspect', Object.keys(frames), true),
      menu('fps', [15, 24, 30, 60], true),
      menu('image', ['both', 'head', 'wave', 'spectrum']),
      menu('slots', [0, 1, 2]),
      options.slots > 0 && menu('layout', ['start', 'end', 'inset']),
      options.slots > 0 &&
        h(
          'label',
          null,
          `${t.size} · ${options.size}%`,
          h('input', {
            type: 'range',
            min: 15,
            max: 45,
            value: options.size,
            onChange: (e) => update('size', Number(e.target.value)),
          })
        ),
      Array.from({ length: options.slots }, (_, index) =>
        h(Camera, { key: index, index, videos, t, devices, setDevices })
      ),
      ['bg', 'ink'].map((key) =>
        h(
          'label',
          { key },
          t[key],
          h('input', {
            type: 'color',
            value: options[key],
            onChange: (e) => update(key, e.target.value),
          })
        )
      )
    )
  );
}

export function Broadcast(props) {
  if (props.disabled) {
    const t = props.locale === 'ru' ? ru : en;
    return h(
      'details',
      { className: 'broadcast' },
      h('summary', null, t.title),
      h('small', null, t.blocked)
    );
  }
  return h(Studio, props);
}

function Studio(props) {
  const t = props.locale === 'ru' ? ru : en;
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState(defaults);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const panel = useRef(null);
  useEffect(() => {
    function close() {
      if (panel.current) {
        panel.current.open = false;
      }
      setOpen(false);
    }
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, []);
  return h(
    'details',
    {
      ref: panel,
      className: 'broadcast',
      onToggle: (e) => setOpen(e.currentTarget.open),
    },
    h('summary', null, t.title),
    open &&
      h(Scene, {
        ...props,
        hasClip: Boolean(file),
        t,
        options,
        setOptions,
        setFile,
        busy,
        setBusy,
        setError,
      }),
    error && h('small', { role: 'alert' }, t[error]),
    open && file && h(Clip, { file, t }),
    file && button(t.clear, () => setFile(null))
  );
}
