import { createElement as h, useEffect, useMemo, useState, memo } from 'react';
import { playbackShape, playbackNose } from '../viewer/tract-probe.js';
import {
  audioReadings,
  audioTime,
  reviewState,
  reviewTier,
  clipAt,
  foldDisplay,
  path,
  scoreRows,
} from './monitor-data.js';
import { AudioPlots, audioViews } from './AudioPlots.js';
import './monitor.css';

const labels = {
  en: {
    options: 'Choose views',
    score: 'Gestural score',
    waveform: 'Output',
    spectrum: 'Spectrum',
    spectrogram: 'Spectrogram',
    pitch: 'Measured pitch',
    vowels: 'Vowel space',
    tube: 'Vocal tract',
    folds: 'Vocal folds',
    meters: 'Articulation',
    slow: 'LF slow motion',
    inspect: 'Inspect score',
    wait: 'Play an utterance to see its articulation and sound.',
    playback: 'Playback',
    review: 'Review',
    lipAmount: 'Lip closure',
    rounding: 'Rounding',
    tongueAmount: 'Constriction',
    tongueLocation: 'Tongue position',
    height: 'Tongue height',
    velum: 'Soft palate',
    voicing: 'Voicing',
    aspiration: 'Aspiration',
    f0: 'Pitch target',
    sound: 'Sound',
    jaw: 'Jaw gap',
    lips: 'Lip opening',
    lungs: 'Lungs',
    nose: 'Nose',
    glottis: 'Glottis',
    teeth: 'Teeth',
    area: 'Area',
    flow: 'Flow',
    classic: 'Classic LF illustration',
    balanced: 'Balanced LF illustration',
    controls: 'Two-mass model inputs. Cycle samples are unavailable.',
    adduction: 'Adduction',
    tension: 'Tension factor',
    rest: 'Signed rest target',
    peak: 'Peak',
    noAudio: 'No audio at this position',
    voiced: 'Voiced',
    unvoiced: 'Unvoiced',
    formants: 'Estimated formants',
    open: 'Open',
    closed: 'Closed',
    time: 's',
  },
  ru: {
    options: 'Выбор графиков',
    score: 'Артикуляционная партитура',
    waveform: 'Звук',
    spectrum: 'Спектр',
    spectrogram: 'Спектрограмма',
    pitch: 'Измеренный тон',
    vowels: 'Гласные',
    tube: 'Речевой тракт',
    folds: 'Голосовые складки',
    meters: 'Артикуляция',
    slow: 'Замедление LF',
    inspect: 'Просмотр партитуры',
    wait: 'Запустите воспроизведение для просмотра артикуляции и звука.',
    playback: 'Воспроизведение',
    review: 'Просмотр',
    lipAmount: 'Смыкание губ',
    rounding: 'Огубление',
    tongueAmount: 'Сужение',
    tongueLocation: 'Позиция языка',
    height: 'Высота языка',
    velum: 'Мягкое нёбо',
    voicing: 'Озвончение',
    aspiration: 'Придыхание',
    f0: 'Заданный тон',
    sound: 'Звук',
    jaw: 'Зазор челюстей',
    lips: 'Раскрытие губ',
    lungs: 'Лёгкие',
    nose: 'Нос',
    glottis: 'Голосовая щель',
    teeth: 'Зубы',
    area: 'Площадь',
    flow: 'Поток',
    classic: 'Схема LF · классическая',
    balanced: 'Схема LF · сбалансированная',
    controls:
      'Параметры двухмассовой модели. Данные отдельных циклов недоступны.',
    adduction: 'Приведение складок',
    tension: 'Коэффициент натяжения',
    rest: 'Площадь покоя со знаком',
    peak: 'Пик',
    noAudio: 'Звук в этой точке отсутствует',
    voiced: 'С голосом',
    unvoiced: 'Без голоса',
    formants: 'Оценка формант',
    open: 'Открыто',
    closed: 'Закрыто',
    time: 'с',
  },
};
const views = ['meters', 'waveform', 'score', 'tube', 'folds', ...audioViews];
const speeds = [50, 100, 200, 500];
const storageKey = 'voice-monitor';
function readOptions() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (speeds.includes(data?.speed) && Array.isArray(data.hidden)) {
      return data;
    }
  } catch {
    /* Storage is optional. */
  }
  return { speed: 100, hidden: [] };
}

function Options({ options, setOptions, t }) {
  const save = (next) => {
    setOptions(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  };
  const { speed, hidden } = options;
  return h(
    'details',
    null,
    h('summary', null, t.options),
    h(
      'div',
      { className: 'vm-options' },
      views.map((id) =>
        h(
          'label',
          { key: id },
          h('input', {
            type: 'checkbox',
            checked: !hidden.includes(id),
            onChange: (e) =>
              save({
                speed,
                hidden: e.target.checked
                  ? hidden.filter((name) => name !== id)
                  : [...hidden, id],
              }),
          }),
          t[id]
        )
      ),
      h(
        'label',
        null,
        t.slow,
        h(
          'select',
          {
            value: speed,
            onChange: (e) => save({ hidden, speed: Number(e.target.value) }),
          },
          speeds.map((n) => h('option', { key: n, value: n }, `${n}×`))
        )
      )
    )
  );
}

function reviewCursor(job, previous) {
  if (previous?.job === job) {
    return previous.playing ? { ...previous, playing: false } : previous;
  }
  const time = job.plan.duration;
  return { job, time, state: reviewState(job, time), phase: 0, playing: false };
}

function playbackCursor(engine, frame, previous, speed) {
  const job = engine?.job ?? engine?.lastJob;
  if (!job?.plan) {
    return previous;
  }
  if (!engine.job) {
    return reviewCursor(job, previous);
  }
  if (frame?.plan !== job.plan) {
    return previous;
  }
  const { time, state } = frame;
  const continuing = previous?.job === job && previous.playing;
  if (continuing && previous.time === time) {
    return previous;
  }
  const phase = continuing
    ? (previous.phase +
        (state.f0 * Math.max(0, time - previous.time)) / speed) %
      1
    : 0;
  return { job, time, state: { ...state }, phase, playing: true };
}

function usePlayback(frameRef, engineRef, speed) {
  const [cursor, setCursor] = useState(() =>
    playbackCursor(engineRef.current, frameRef.current, null, speed)
  );
  useEffect(() => {
    let handle,
      previous,
      updated = -Infinity;
    const tick = (now) => {
      handle = requestAnimationFrame(tick);
      if (now - updated < 32) {
        return;
      }
      updated = now;
      const next = playbackCursor(
        engineRef.current,
        frameRef.current,
        previous,
        speed
      );
      if (previous !== next) {
        previous = next;
        setCursor((current) =>
          !next.playing && current?.job === next.job
            ? { ...current, playing: false }
            : next
        );
      }
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [frameRef, engineRef, speed]);
  const inspect = (time) =>
    setCursor((current) => {
      const state = reviewState(current.job, time);
      return {
        ...current,
        time,
        state,
        phase: ((time * state.f0) / speed) % 1,
      };
    });
  return [cursor, inspect];
}

function plot(d, className) {
  return h('path', {
    d,
    className,
    fill: 'none',
    stroke: 'currentColor',
    vectorEffect: 'non-scaling-stroke',
    strokeWidth: 1.6,
  });
}

const Score = memo(({ plan, clips, t }) => {
  const rows = scoreRows(plan, clips);
  const marks = [];
  let last = -1;
  for (const segment of plan.segments) {
    const symbol = segment.token?.symbol;
    const pos = (segment.start + segment.end) / (2 * plan.duration);
    if (!symbol || pos - last < 0.052) {
      continue;
    }
    last = pos;
    marks.push(
      h(
        'span',
        { key: segment.start, style: { left: `${pos * 100}%` } },
        symbol
      )
    );
  }
  return h(
    'div',
    { className: 'vm-score' },
    rows.map(({ id, d }) =>
      h(
        'div',
        { key: id, className: `vm-row vm-${id}` },
        h('span', null, t[id]),
        h(
          'svg',
          {
            viewBox: '0 0 640 26',
            preserveAspectRatio: 'none',
            'aria-hidden': true,
          },
          plot(d)
        )
      )
    ),
    h('div', { className: 'vm-ipa' }, marks)
  );
});

function meter(name, value) {
  return h('div', { key: name }, h('dt', null, name), h('dd', null, value));
}
function Meters({ shape, state, symbol, t }) {
  return h(
    'dl',
    { className: 'vm-meters' },
    meter(t.sound, symbol || '—'),
    meter(t.voicing, state.voicing > 0.5 ? t.voiced : t.unvoiced),
    meter(t.f0, `${Math.round(state.f0)} Hz`),
    meter(t.lungs, `${Math.round(state.lungPressure)} Pa`),
    meter(t.jaw, `${shape.articulators.jaw.toFixed(2)} cm`),
    meter(t.lips, `${shape.lipOpening.toFixed(2)} cm²`),
    meter(t.rounding, `${Math.round(state.rounding * 100)}%`),
    meter(t.velum, shape.velumArea > 0.001 ? t.open : t.closed)
  );
}

function db(value) {
  return value > 0 ? `${(20 * Math.log10(value)).toFixed(1)} dBFS` : '−∞ dBFS';
}
function Waveform({ cursor, t }) {
  const { job, time, state } = cursor;
  const data = audioReadings(job, audioTime(job, time), state.voicing > 0.5);
  if (!data) {
    return h('small', null, t.noAudio);
  }
  const { samples, peak, rms, formants } = data;
  return h(
    'div',
    null,
    h(
      'svg',
      {
        className: 'vm-wave',
        viewBox: '0 0 640 80',
        preserveAspectRatio: 'none',
        'aria-hidden': true,
      },
      plot('M0 40H640', 'vm-rule'),
      plot(path(samples, 640, 40, 39, 2048))
    ),
    h(
      'div',
      { className: 'vm-line' },
      h(
        'span',
        null,
        `${((samples.length * 1000) / job.sampleRate).toFixed(0)} ms`
      ),
      h('span', null, `RMS ${db(rms)}`),
      h('span', null, `${t.peak} ${db(peak)}`)
    ),
    h(
      'div',
      { className: 'vm-line' },
      t.formants,
      [0, 1, 2].map((i) =>
        h(
          'b',
          { key: i },
          `F${i + 1} ${formants[i] ? Math.round(formants[i]) : '—'} Hz`
        )
      )
    )
  );
}

function Tube({ shape, head, tier, t }) {
  const nose = playbackNose(head, tier, shape.velumArea);
  const port = (shape.velumIndex / shape.areas.length) * 300;
  const width = 320 - port;
  const radius = (areas) =>
    Float64Array.from(areas, (x) => Math.sqrt(x / Math.PI));
  const oral = radius(shape.areas);
  const nasal = radius(nose.areas);
  const scale = 30 / Math.max(1, ...oral, ...nasal);
  return h(
    'div',
    null,
    h(
      'svg',
      { viewBox: '0 0 320 134', 'aria-hidden': true },
      plot('M0 93H300', 'vm-rule'),
      plot(path(oral, 300, 93, scale)),
      plot(path(oral, 300, 93, -scale)),
      h(
        'g',
        { transform: `translate(${port} 0)`, className: 'vm-nose' },
        plot(path(nasal, width, 32, scale)),
        plot(path(nasal, width, 32, -scale)),
        h('line', {
          x1: 0,
          x2: 0,
          y1: 32,
          y2: 93,
          stroke: 'currentColor',
          strokeWidth: Math.max(
            1,
            2 * Math.sqrt(shape.velumArea / Math.PI) * scale
          ),
          strokeDasharray: shape.velumArea > 0.001 ? 'none' : '3 4',
        })
      ),
      h('text', { x: 0, y: 22 }, t.velum),
      h('text', { x: 0, y: 41 }, `${shape.velumArea.toFixed(2)} cm²`),
      h('text', { x: 319, y: 10, textAnchor: 'end' }, t.nose),
      shape.teeth &&
        plot(
          `M${(300 * shape.teeth.index) / shape.areas.length} 61v62`,
          'vm-marker'
        )
    ),
    h(
      'div',
      { className: 'vm-line' },
      t.glottis,
      h('b', null, `${shape.length.toFixed(1)} cm`),
      t.teeth
    )
  );
}

function Folds({ head, shape, phase, t, speed, job, time }) {
  const display = foldDisplay(job, time, shape, head);
  if (display.source === 'folds') {
    return h(
      'div',
      null,
      h('small', null, t.controls),
      h(
        'dl',
        { className: 'vm-meters' },
        meter(t.adduction, `${(100 * display.adduction).toFixed(1)}%`),
        meter(t.tension, `${display.tension.toFixed(2)}×`),
        meter(t.rest, `${display.restMm2.toFixed(2)} mm²`)
      )
    );
  }
  const { area, flow, balanced } = display;
  const index = Math.round(phase * (area.length - 1));
  const gap = Math.min(38, area[index] * 1.6);
  return h(
    'div',
    null,
    h(
      'svg',
      { viewBox: '0 0 320 134', 'aria-hidden': true },
      h('ellipse', {
        cx: 51,
        cy: 66,
        rx: 48,
        ry: 62,
        stroke: 'currentColor',
        fill: 'none',
      }),
      plot('M41 16Q-14 68 37 117 M61 16Q116 68 65 117'),
      h('path', {
        className: 'vm-aperture',
        d: `M51 15 Q${51 - gap * 2} 66 51 114 Q${51 + gap * 2} 66 51 15Z`,
      }),
      h(
        'g',
        { transform: 'translate(118 0)' },
        plot('M0 62H200M0 126H200', 'vm-rule'),
        plot(path(area, 200, 62, 38 / Math.max(1, ...area)), 'vm-f0'),
        plot(path(flow, 200, 126, 38 / Math.max(1, ...flow))),
        plot(`M${phase * 200} 20V126`, 'vm-marker'),
        h('text', { x: 0, y: 14 }, `${t.area} · ${area[index].toFixed(1)} mm²`),
        h(
          'text',
          { x: 0, y: 80 },
          `${t.flow} · ${flow[index].toFixed(0)} cm³/s`
        )
      )
    ),
    h(
      'div',
      { className: 'vm-line' },
      balanced ? t.balanced : t.classic,
      `${t.slow} ${speed}×`
    )
  );
}

export function Monitor({ frameRef, engineRef, head, locale }) {
  const t = labels[locale] ?? labels.en;
  const [options, setOptions] = useState(readOptions);
  const [cursor, inspect] = usePlayback(frameRef, engineRef, options.speed);
  const plan = cursor?.job.plan;
  const activeHead = cursor
    ? (clipAt(cursor.job, cursor.time)?.plan.head ??
      plan.head ??
      cursor.job.head ??
      head)
    : head;
  const tier = cursor && reviewTier(cursor.job, cursor.time);
  const shape = useMemo(
    () => (cursor ? playbackShape(cursor.state, activeHead, tier) : null),
    [cursor, activeHead, tier]
  );
  const card = (id, child) =>
    options.hidden.includes(id)
      ? null
      : h(
          'section',
          { className: `vm-card vm-card-${id}` },
          h('strong', null, t[id]),
          child
        );
  const controls = h(Options, { options, setOptions, t });
  if (!cursor) {
    return h(
      'div',
      { className: 'voice-monitor' },
      controls,
      h('small', null, t.wait)
    );
  }
  const { state, time, playing, phase } = cursor;
  const symbol = plan.segments.find((s) => s.start <= time && time < s.end)
    ?.token?.symbol;
  const fraction = plan.duration ? time / plan.duration : 0;
  return h(
    'div',
    { className: 'voice-monitor' },
    controls,
    h(
      'div',
      { className: 'vm-line' },
      playing ? t.playback : t.review,
      h('b', null, `${time.toFixed(2)} / ${plan.duration.toFixed(2)} ${t.time}`)
    ),
    h('input', {
      type: 'range',
      'aria-label': t.inspect,
      min: 0,
      max: plan.duration,
      step: 0.001,
      value: time,
      disabled: playing,
      onChange: (e) => inspect(Number(e.target.value)),
    }),
    card('meters', h(Meters, { shape, state, t, symbol })),
    card('waveform', h(Waveform, { cursor, t })),
    card(
      'score',
      h(
        'div',
        {
          className: 'vm-timeline',
          style: { '--vm-position': `${100 * fraction}%` },
        },
        h(Score, { plan, clips: cursor.job.clips, t })
      )
    ),
    h(
      'div',
      { className: 'vm-pair' },
      card('tube', h(Tube, { shape, head: activeHead, tier, t })),
      card(
        'folds',
        h(Folds, {
          shape,
          job: cursor.job,
          time,
          head: activeHead,
          phase,
          t,
          speed: options.speed,
        })
      )
    ),
    audioViews.some((id) => !options.hidden.includes(id)) &&
      h(AudioPlots, {
        job: cursor.job,
        time: audioTime(cursor.job, time),
        hidden: options.hidden,
        card,
        t,
      })
  );
}
