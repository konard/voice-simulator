import {
  createElement as h,
  memo,
  useEffect,
  useState,
  useRef,
  useMemo,
} from 'react';
import { VOWELS, CONSONANTS } from '../../../../src/ipa/inventory.js';
import {
  EXERCISES,
  PADS,
  noteName,
  instrumentRequest,
} from './instrument-score.js';

const labels = {
  en: {
    title: 'Voice instrument',
    failed: 'Unable to play the sound.',
    sing: 'Sing',
    beatbox: 'Beatbox',
    creatures: 'Creatures',
    score: 'Score',
    play: 'Play score',
    stop: 'Stop',
    clear: 'Clear',
    write: 'Add played notes to score',
    tempo: 'Tempo',
    swing: 'Swing',
    transpose: 'Semitones',
    vibrato: 'Vibrato (cents)',
    vowel: 'Vowel',
    kick: 'Kick',
    hat: 'Hi-hat',
    snare: 'Snare',
    growl: 'Growl',
    chirp: 'Chirp',
    help: 'Enter notes from C2 to C♯5 using # for sharps. D4/ma:1! sings /ma/ for one beat with an accent. Use - for a rest. Each step defaults to half a beat. Lengths in beats are 0.25, 0.5, 0.75, 1, 1.5 or 2. Up to 64 steps and 10 s per rest. Export the last performance from the speech panel.',
    error: 'Check the step or pitch range (60–600 Hz) at position',
    audition: 'Play sounds',
    examples: 'Load exercise',
    midi: 'Connect MIDI',
    disconnect: 'Disconnect MIDI',
    unavailable: 'No MIDI keyboard available. Use the keys above.',
    chart: 'IPA · consonants between vowels',
    grid: 'Step sequencer',
    rest: 'Rest',
    front: 'Front',
    back: 'Back',
    central: 'Central',
    vowels: 'IPA · vowels from close to open',
  },
  ru: {
    title: 'Голосовой инструмент',
    failed: 'Не удалось воспроизвести звук.',
    sing: 'Пение',
    beatbox: 'Битбокс',
    creatures: 'Существа',
    score: 'Партитура',
    play: 'Сыграть',
    stop: 'Стоп',
    clear: 'Очистить',
    write: 'Добавлять сыгранные ноты в партитуру',
    tempo: 'Темп',
    swing: 'Свинг',
    transpose: 'Полутоны',
    vibrato: 'Вибрато (центы)',
    vowel: 'Гласный',
    kick: 'Бочка',
    hat: 'Хай-хэт',
    snare: 'Малый барабан',
    growl: 'Рык',
    chirp: 'Щебет',
    help: 'Введите ноты от C2 до C♯5, диез пишется как #. D4/ma:1! поёт /ma/ одну долю с акцентом. Знак - задаёт паузу. По умолчанию шаг длится полдоли. Длительности в долях — 0.25, 0.5, 0.75, 1, 1.5 или 2. До 64 шагов, пауза до 10 с. Последнюю запись можно скачать на панели речи.',
    error: 'Проверьте шаг или диапазон частот (60–600 Гц) в позиции',
    audition: 'Сыграть звуки',
    examples: 'Загрузить упражнение',
    midi: 'Подключить MIDI',
    disconnect: 'Отключить MIDI',
    unavailable: 'MIDI-клавиатура недоступна. Используйте клавиши выше.',
    chart: 'МФА · согласные между гласными',
    grid: 'Пошаговый секвенсор',
    rest: 'Пауза',
    front: 'Передние',
    back: 'Задние',
    central: 'Средние',
    vowels: 'МФА · гласные от закрытых к открытым',
  },
};

const places = [
  'bilabial',
  'labiodental',
  'dental',
  'alveolar',
  'postalveolar',
  'retroflex',
  'alveolopalatal',
  'palatal',
  'velar',
  'uvular',
  'pharyngeal',
  'glottal',
  'labial-velar',
  'labial-palatal',
];
const manners = [...new Set(Object.values(CONSONANTS).map((c) => c.manner))];
const russian = Object.fromEntries(
  [...places, ...manners].map((key, i) => [
    key,
    [
      'Губно-губные',
      'Губно-зубные',
      'Зубные',
      'Альвеолярные',
      'Постальвеолярные',
      'Ретрофлексные',
      'Альвеоло-палатальные',
      'Палатальные',
      'Велярные',
      'Увулярные',
      'Фарингальные',
      'Гортанные',
      'Губно-велярные',
      'Губно-палатальные',
      'Смычные',
      'Носовые',
      'Дрожащие',
      'Одноударные',
      'Щелевые',
      'Боковые щелевые',
      'Аппроксиманты',
      'Боковые аппроксиманты',
      'Щёлкающие',
    ][i],
  ])
);

function button(label, onClick, props = {}) {
  return h('button', { type: 'button', key: label, onClick, ...props }, label);
}

function Chart({ title, columns, rows, renderCell }) {
  return h(
    'details',
    { className: 'settings' },
    h('summary', null, title),
    h(
      'div',
      {
        className: 'instrument-chart',
        tabIndex: 0,
        role: 'region',
        'aria-label': title,
      },
      h(
        'table',
        null,
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('td'),
            columns.map((col) => h('th', { key: col, scope: 'col' }, col))
          )
        ),
        h(
          'tbody',
          null,
          rows.map((row, i) =>
            h(
              'tr',
              { key: row },
              h('th', { scope: 'row' }, row),
              columns.map((col, j) => h('td', { key: col }, renderCell(i, j)))
            )
          )
        )
      )
    )
  );
}

const chartVowels = Object.values(VOWELS);
const heights = [...new Set(chartVowels.map((v) => v.height))].sort(
  (a, b) => b - a
);
const consonants = Object.values(CONSONANTS);
const Explorer = memo(({ locale, vowel, setVowel, play }) => {
  const t = labels[locale];
  const local = (key) => (locale === 'ru' ? russian[key] : key);
  return [
    h(Chart, {
      key: 'vowels',
      title: t.vowels,
      columns: [t.front, t.central, t.back],
      rows: heights.map((n) => String(n)),
      renderCell: (i, j) =>
        chartVowels
          .filter(
            (v) => v.height === heights[i] && Math.round(v.backness * 2) === j
          )
          .map(({ symbol }) =>
            button(
              symbol,
              () => {
                setVowel(symbol);
                play(symbol);
              },
              { 'aria-pressed': symbol === vowel }
            )
          ),
    }),
    h(Chart, {
      key: 'consonants',
      title: `${t.chart} · /${vowel}…${vowel}/`,
      columns: places.map(local),
      rows: manners.map(local),
      renderCell: (i, j) =>
        consonants
          .filter((c) => c.manner === manners[i] && c.place === places[j])
          .map(({ symbol }) =>
            button(symbol, () => play(`${vowel}${symbol}${vowel}`))
          ),
    }),
  ];
});

function Midi({ t, play }) {
  const [access, setAccess] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!access) {
      return;
    }
    const inputs = Array.from(access.inputs.values());
    const receive = ({ data: [status, key, velocity] }) => {
      if ((status & 240) === 144 && velocity && key >= 36 && key <= 73) {
        play(noteName(key));
      }
    };
    for (const input of inputs) {
      input.addEventListener('midimessage', receive);
    }
    return () => {
      for (const input of inputs) {
        input.removeEventListener('midimessage', receive);
        input.close();
      }
    };
  }, [access, play]);
  if (!globalThis.navigator?.requestMIDIAccess) {
    return null;
  }
  const connect = async () => {
    if (access) {
      setAccess(null);
      return;
    }
    try {
      const next = await navigator.requestMIDIAccess();
      setFailed(!next.inputs.size);
      if (next.inputs.size) {
        setAccess(next);
      }
    } catch {
      setFailed(true);
    }
  };
  return h(
    'div',
    null,
    button(access ? t.disconnect : t.midi, connect),
    failed ? h('small', { role: 'status' }, t.unavailable) : null
  );
}

function slider(label, value, min, max, change, unit = '') {
  return h(
    'label',
    { key: label, className: 'field' },
    h('span', null, `${label} · ${value}${unit}`),
    h('input', {
      type: 'range',
      min,
      max,
      value,
      onChange: (e) => change(Number(e.target.value)),
    })
  );
}

function compile(score, settings) {
  try {
    return { request: instrumentRequest(score, settings) };
  } catch (error) {
    return { error: error.message };
  }
}

function Steps({ score, setScore, t }) {
  const tokens = score.trim() ? score.trim().split(/\s+/u) : [];
  const options = ['kick', 'hat', 'snare', 'growl', 'chirp', '-'];
  if (tokens.length > 64) {
    return null;
  }
  return h(
    'details',
    { className: 'settings' },
    h('summary', null, t.grid),
    h(
      'div',
      { className: 'instrument-steps' },
      tokens.map((token, i) => {
        const update = (next) =>
          setScore(
            tokens
              .map((step, j) => (i === j ? next : step))
              .filter(Boolean)
              .join(' ')
          );
        const choices = options.includes(token) ? options : [token, ...options];
        return h(
          'label',
          { key: i },
          String(i + 1),
          h(
            'select',
            { value: token, onChange: (e) => update(e.target.value) },
            choices.map((name) =>
              h(
                'option',
                { key: name, value: name },
                name === '-'
                  ? t.rest
                  : Object.hasOwn(PADS, name)
                    ? t[name]
                    : name
              )
            ),
            h('option', { value: '' }, '×')
          )
        );
      }),
      button('+', () => setScore([...tokens, '-'].join(' ')), {
        disabled: tokens.length >= 64,
      })
    )
  );
}

export function Instrument({ locale, onPlay, onStop }) {
  const t = labels[locale];
  const [score, setScore] = useState(EXERCISES.sing);
  const [tempo, setTempo] = useState(108);
  const [vibrato, setVibrato] = useState(15);
  const [transpose, setTranspose] = useState(0);
  const [swing, setSwing] = useState(0);
  const [vowel, setVowel] = useState('a');
  const [record, setRecord] = useState(false);
  const [failure, setFailure] = useState('');
  const perform = async (request) => {
    setFailure('');
    try {
      await onPlay(request);
    } catch (reason) {
      setFailure(reason.message || t.failed);
    }
  };
  const settings = useMemo(
    () => ({ tempo, swing, vibrato, vowel, transpose }),
    [tempo, swing, vibrato, vowel, transpose]
  );
  const { request, error } = useMemo(
    () => compile(score, settings),
    [score, settings]
  );
  const keyboard = useMemo(
    () =>
      Array.from({ length: 25 }, (_, i) => {
        const name = noteName(i + 48);
        return { name, disabled: !compile(name, settings).request };
      }),
    [settings]
  );
  const callbacks = useRef({});
  const [play] = useState(() => (step) => callbacks.current.play(step));
  const [preview] = useState(() => (ipa) => callbacks.current.preview(ipa));
  useEffect(() => {
    callbacks.current = {
      play(step) {
        const next = compile(step, settings);
        if (next.request) {
          perform(next.request);
        }
        if (record && next.request) {
          const token = Object.hasOwn(PADS, step) ? step : `${step}/${vowel}`;
          setScore((old) => `${old.trim()} ${token}`.trim().slice(0, 2048));
        }
      },
      preview(ipa) {
        perform({ ipa: true, text: ipa, lang: 'en', breaths: false });
      },
    };
  });
  return h(
    'section',
    { className: 'panel instrument', 'aria-labelledby': 'instrument-title' },
    h('h2', { id: 'instrument-title' }, t.title),
    h(
      'div',
      { className: 'instrument-buttons' },
      h('small', null, t.examples),
      Object.entries(EXERCISES).map(([name, value]) =>
        button(t[name], () => setScore(value))
      )
    ),
    h(
      'label',
      { className: 'field' },
      h('span', null, t.score),
      h('textarea', {
        rows: 2,
        maxLength: 2048,
        value: score,
        spellCheck: false,
        onChange: (e) => setScore(e.target.value),
      })
    ),
    h(Steps, { score, setScore, t }),
    failure ? h('small', { role: 'alert' }, failure) : null,
    score.trim() && error
      ? h('small', { role: 'alert' }, `${t.error} ${error}`)
      : null,
    h(
      'div',
      { className: 'instrument-buttons' },
      button(t.play, () => perform(request), {
        className: 'primary',
        disabled: !request,
      }),
      button(t.stop, onStop),
      button(t.clear, () => setScore(''))
    ),
    h('small', null, t.help),
    h(
      'div',
      { className: 'row' },
      slider(t.tempo, tempo, 60, 180, setTempo, ' BPM'),
      slider(t.swing, swing, 0, 35, setSwing, '%'),
      slider(t.vibrato, vibrato, 0, 75, setVibrato),
      slider(t.transpose, transpose, -5, 5, setTranspose)
    ),
    h(
      'div',
      {
        className: 'instrument-buttons',
        role: 'group',
        'aria-label': t.audition,
      },
      Object.entries(PADS).map(([key, pad]) =>
        button(`${t[key]} · ${pad.ipa}`, () => play(key), { title: key })
      ),
      button(t.rest, () =>
        setScore((old) => `${old.trim()} -`.trim().slice(0, 2048))
      )
    ),
    h(
      'label',
      { className: 'toggle' },
      h('input', {
        type: 'checkbox',
        checked: record,
        onChange: (e) => setRecord(e.target.checked),
      }),
      t.write
    ),
    h(
      'label',
      { className: 'field' },
      h('span', null, t.vowel),
      h(
        'select',
        { value: vowel, onChange: (e) => setVowel(e.target.value) },
        chartVowels.map(({ symbol }) => h('option', { key: symbol }, symbol))
      )
    ),
    h(
      'div',
      { className: 'instrument-keys' },
      keyboard.map(({ name, disabled }) =>
        button(name, () => play(name), {
          className: name.includes('#') ? 'sharp' : '',
          disabled,
        })
      )
    ),
    h(Midi, { t, play }),
    h(Explorer, { locale, vowel, setVowel, play: preview })
  );
}
