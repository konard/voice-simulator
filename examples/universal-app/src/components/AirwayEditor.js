import { createElement as h, useEffect, useRef, useState } from 'react';

const EN = {
  title: 'Fit an airway scan',
  hint: 'Use a neutral, open tract from glottis to lips. Binary STL in millimetres, +Z up, up to 60,000 triangles. The file stays on this device.',
  sample: 'Try Dresden MRI · ə',
  load: 'Open STL…',
  stop: 'Cancel',
  error:
    'Cannot trace the airway. Check the scale, two open ends and file format.',
  busy: 'Measuring airway sections…',
  chart:
    'Area (cm²) from glottis to lips. Solid line shows the scan, dashed line shows the fitted model.',
  rms: 'Root mean square area error',
  apply: 'Apply four tract settings',
  done: 'Applied. Speak again to hear this geometry.',
  sections: 'sections',
  clear: 'Clear scan',
};
const RU = {
  title: 'Подгонка по форме голосового тракта',
  hint: 'Нейтральный тракт, открытый от голосовой щели до губ. Двоичный STL в миллиметрах, +Z вверх, до 60 000 треугольников. Файл остаётся на устройстве.',
  sample: 'МРТ из Дрездена · ə',
  load: 'Открыть STL…',
  stop: 'Отмена',
  error:
    'Не удалось измерить тракт. Проверьте масштаб, два открытых конца и формат файла.',
  busy: 'Измеряются сечения тракта…',
  chart:
    'Площадь (см²) от голосовой щели до губ. Сплошная линия — данные МРТ, пунктир — модель.',
  rms: 'Среднеквадратическая ошибка площади',
  apply: 'Применить четыре параметра тракта',
  done: 'Параметры изменены. Послушайте голос ещё раз.',
  sections: 'сечений',
  clear: 'Убрать снимок',
};

function Profile({ result, t }) {
  const { scan, fit } = result;
  const measured = scan.sections.map((s) => s.area);
  const scale = 84 / Math.max(...measured, ...fit.fitted);
  const line = (values, stroke, dash) =>
    h('polyline', {
      points: values
        .map((a, i) => `${scan.sections[i].at * 400},${90 - a * scale}`)
        .join(' '),
      stroke,
      strokeWidth: 2,
      strokeDasharray: dash,
      fill: 'none',
    });
  return h(
    'figure',
    { className: 'airway-profile' },
    h(
      'svg',
      { viewBox: '0 0 400 94', role: 'img', 'aria-label': t.chart },
      line(measured, 'var(--accent)'),
      line(fit.fitted, 'currentColor', '5 4')
    ),
    h('figcaption', { className: 'hint' }, t.chart),
    h(
      'p',
      null,
      `${scan.length.toFixed(2)} cm · ${measured.length} ${t.sections}`
    ),
    h(
      'p',
      null,
      `${t.rms} ${fit.before.toFixed(2)} → ${fit.error.toFixed(2)} cm²`
    )
  );
}

export function AirwayEditor({ head, onHead, locale }) {
  const t = locale === 'ru' ? RU : EN;
  const worker = useRef(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => worker.current?.terminate(), []);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  }
  function load(file) {
    stop();
    setResult(null);
    setBusy(true);
    try {
      const task = new Worker(
        new URL('../engine/airway-worker.js', import.meta.url),
        { type: 'module' }
      );
      worker.current = task;
      const finish = (value) => {
        if (worker.current === task) {
          stop();
          setResult(value);
        }
      };
      task.onmessage = ({ data }) => finish(data);
      task.onerror = () => finish({ error: true });
      task.postMessage({ file, head });
    } catch {
      stop();
      setResult({ error: true });
    }
  }
  const button = (label, action) =>
    h('button', { type: 'button', onClick: action }, label);
  return h(
    'details',
    null,
    h('summary', null, t.title),
    h('p', { className: 'hint' }, t.hint),
    h(
      'div',
      { className: 'portrait-tools' },
      button(t.sample, () => load(null)),
      h(
        'label',
        { className: 'file-button' },
        t.load,
        h('input', {
          type: 'file',
          accept: '.stl',
          onChange: (e) => {
            const file = e.target.files[0];
            if (file) {
              load(file);
            }
            e.target.value = '';
          },
        })
      ),
      busy ? button(t.stop, stop) : null
    ),
    busy ? h('progress', { 'aria-label': t.busy }) : null,
    result?.error ? h('p', { role: 'alert' }, t.error) : null,
    result?.done ? h('p', { role: 'status' }, t.done) : null,
    result?.fit
      ? h(
          'div',
          null,
          h(Profile, { result, t }),
          h(
            'div',
            { className: 'portrait-tools' },
            button(t.apply, () => {
              onHead({ ...head, ...result.fit.settings });
              setResult({ done: true });
            }),
            button(t.clear, () => setResult(null))
          )
        )
      : null
  );
}
