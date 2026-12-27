import { createElement as h, useEffect, useRef, useState } from 'react';
import { getHeadParameter } from '../../../../src/head-config.js';
import { parameterLabel } from '../i18n.js';
import { detectPortrait, fitPortrait } from '../viewer/portrait.js';
import './portrait.css';

const EN = {
  add: 'Fit a portrait…',
  apply: 'Apply face and proportions',
  reset: 'Reset markers',
  clear: 'Remove photo',
  tip: 'Choose a centred, upright face with a neutral expression. Processing stays on this device. The photo is excluded from voice exports.',
  move: 'Drag the markers or focus one and use arrow keys. Check the eyes, base of the nose, mouth corners, edges of the cheeks and chin.',
  weak: 'Low contrast. Check all markers before applying.',
  invalid: 'Check marker order from left to right and from eyes to chin.',
  error: 'Choose a clear JPEG, PNG or WebP portrait up to 16 MB.',
  proportions: 'Face and airway proportions',
  leftEye: 'Left eye',
  rightEye: 'Right eye',
  nose: 'Base of nose',
  leftLip: 'Left mouth corner',
  rightLip: 'Right mouth corner',
  leftCheek: 'Left cheek',
  rightCheek: 'Right cheek',
  chin: 'Chin',
  restored: 'Photo removed. Voice settings are unchanged.',
  done: 'Applied four estimated proportions. Fine-tune them below.',
};
const RU = {
  add: 'Загрузить портрет…',
  apply: 'Применить лицо и пропорции',
  reset: 'Сбросить метки',
  clear: 'Удалить фото',
  tip: 'Выберите фото анфас с нейтральным выражением лица в центре кадра. Обработка на устройстве. Фото не входит в файл голоса.',
  move: 'Перетащите метки пальцем, мышью или клавишами со стрелками. Проверьте глаза, основание носа, уголки губ, края щёк и подбородок.',
  weak: 'Низкий контраст. Проверьте все метки перед применением.',
  invalid: 'Проверьте порядок меток слева направо и от глаз к подбородку.',
  error: 'Выберите чёткий портрет JPEG, PNG или WebP до 16 МБ.',
  proportions: 'Пропорции лица и дыхательных путей',
  leftEye: 'Левый глаз',
  rightEye: 'Правый глаз',
  nose: 'Основание носа',
  leftLip: 'Левый уголок губ',
  rightLip: 'Правый уголок губ',
  leftCheek: 'Левая щека',
  rightCheek: 'Правая щека',
  chin: 'Подбородок',
  restored: 'Фото удалено. Настройки голоса сохранены.',
  done: 'Четыре пропорции применены. Их можно изменить ниже.',
};

function raster(source, size) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, size / Math.max(source.width, source.height));
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function readPortrait(file) {
  if (
    file.size > 16_000_000 ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  ) {
    throw new Error();
  }
  const image = await globalThis.createImageBitmap(file);
  try {
    const canvas = raster(image, 1024);
    const small = raster(canvas, 192);
    const { width, height } = small;
    const { weak, points } = detectPortrait(
      small.getContext('2d').getImageData(0, 0, width, height)
    );
    for (const p of Object.values(points)) {
      p[0] *= canvas.width / width;
      p[1] *= canvas.height / height;
    }
    return { canvas, points, weak, name: file.name };
  } finally {
    image.close();
  }
}

const shifts = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function Marker({ name, title, position, canvas, move }) {
  const [x, y] = position;
  const { width, height } = canvas;
  const update = (u, v) =>
    move(name, [
      Math.max(0, Math.min(width - 1, u)),
      Math.max(0, Math.min(height - 1, v)),
    ]);
  return h('button', {
    className: 'portrait-marker',
    type: 'button',
    title,
    'aria-label': title,
    style: { left: `${(100 * x) / width}%`, top: `${(100 * y) / height}%` },
    onPointerDown: (e) => e.currentTarget.setPointerCapture(e.pointerId),
    onPointerMove: (e) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        const box = e.currentTarget.parentElement.getBoundingClientRect();
        update(
          (width * (e.clientX - box.left)) / box.width,
          (height * (e.clientY - box.top)) / box.height
        );
      }
    },
    onKeyDown: (e) => {
      const shift = shifts[e.key];
      if (shift) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        update(x + shift[0] * step, y + shift[1] * step);
      }
    },
  });
}

function Landmarks({ photo, points, setPoints, t }) {
  const ref = useRef(null);
  const { canvas } = photo;
  useEffect(() => {
    ref.current.getContext('2d').drawImage(canvas, 0, 0);
  }, [canvas]);
  return h(
    'div',
    {
      className: 'portrait-preview',
      style: {
        aspectRatio: canvas.width / canvas.height,
        maxWidth: Math.min(460, (460 * canvas.width) / canvas.height),
      },
    },
    h('canvas', { ref, width: canvas.width, height: canvas.height }),
    Object.entries(points).map(([key, position]) =>
      h(Marker, {
        key,
        name: key,
        title: t[key],
        position,
        canvas,
        move: (name, p) => setPoints({ ...points, [name]: p }),
      })
    )
  );
}

function Proportions({ head, onHead, locale, t }) {
  return h(
    'details',
    { className: 'editor-group' },
    h('summary', null, t.proportions),
    h(
      'div',
      { className: 'editor-sliders' },
      [
        'headWidth',
        'headHeight',
        'noseLength',
        'mouthWidth',
        'lipThickness',
        'tongueSize',
        'oralWidth',
        'nasalSize',
        'vocalTractLength',
        'pharynxWidth',
      ].map((key) => {
        const parameter = getHeadParameter(key);
        const { min, max, step } = parameter;
        return h(
          'label',
          { key, className: 'slider' },
          h(
            'span',
            { className: 'slider-label' },
            parameterLabel(parameter, locale),
            h('output', null, `${head[key].toFixed(2)} ${parameter.unit}`)
          ),
          h('input', {
            type: 'range',
            min,
            max,
            step,
            value: head[key],
            onChange: (e) => onHead({ ...head, [key]: Number(e.target.value) }),
          })
        );
      })
    )
  );
}

export function PortraitEditor({ head, onHead, locale, onFace }) {
  const t = locale === 'ru' ? RU : EN;
  const [photo, setPhoto] = useState(null);
  const [points, setPoints] = useState(null);
  const [message, setMessage] = useState('');
  const generation = useRef(0);
  const load = async (file) => {
    if (!file) {
      return;
    }
    const id = ++generation.current;
    try {
      const portrait = await readPortrait(file);
      if (id === generation.current) {
        setPhoto(portrait);
        setPoints(portrait.points);
        setMessage('');
      }
    } catch {
      if (id === generation.current) {
        setMessage(t.error);
      }
    }
  };
  const fit = points && fitPortrait(points);
  const move = (next) => {
    setMessage('');
    setPoints(next);
  };
  const apply = () => {
    const next = { ...head, ...fit };
    onFace(next, { ...photo, points });
    onHead(next);
    setMessage(t.done);
  };
  const clear = () => {
    generation.current++;
    onFace(head, null);
    setPhoto(null);
    setPoints(null);
    setMessage(t.restored);
  };
  return h(
    'div',
    { className: 'portrait-editor' },
    h(
      'div',
      { className: 'portrait-tools' },
      h(
        'label',
        { className: 'file-button' },
        t.add,
        h('input', {
          type: 'file',
          accept: 'image/jpeg,image/png,image/webp',
          onChange: (e) => {
            load(e.target.files?.[0]);
            e.target.value = '';
          },
        })
      ),
      photo && h('button', { type: 'button', onClick: clear }, t.clear)
    ),
    h('p', { className: 'hint' }, photo ? t.move : t.tip),
    photo?.weak && h('p', { className: 'error' }, t.weak),
    photo && h(Landmarks, { photo, points, setPoints: move, t }),
    photo &&
      h(
        'p',
        { className: 'hint' },
        fit
          ? Object.entries(fit)
              .map(
                ([key, value]) =>
                  `${parameterLabel(getHeadParameter(key), locale)} ×${value}`
              )
              .join(' · ')
          : t.invalid
      ),
    photo &&
      h(
        'div',
        { className: 'portrait-tools' },
        h(
          'button',
          {
            type: 'button',
            className: 'primary',
            disabled: !fit,
            onClick: apply,
          },
          t.apply
        ),
        h(
          'button',
          { type: 'button', onClick: () => move(photo.points) },
          t.reset
        )
      ),
    h('span', { role: 'status' }, message),
    h(Proportions, { head, onHead, locale, t })
  );
}
