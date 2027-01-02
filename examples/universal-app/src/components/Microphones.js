import { createElement as h, useEffect, useRef, useState } from 'react';
import { encodeWav } from '../../../../src/audio/wav.js';
import { download } from '../download.js';
import { measureClapOffsets } from '../engine/calibration-offsets.js';
import { calibrationRecorder } from '../engine/calibration.js';

const en = {
  title: 'Microphone calibration',
  offsets: 'Compare clap times',
  arrivals:
    'Arrival times relative to the first clear clap. Positive values mean later. WAVs stay unchanged.',
  reference: 'reference',
  uncertain: 'no reliable match',
  note: 'Record all available microphones locally for up to 30 seconds. Get consent from everyone present. Nothing is uploaded. The browser may limit inputs. Clap once to compare arrival times across channels.',
  start: 'Record all microphones',
  waiting: 'Opening microphones…',
  recording: 'Recording',
  stop: 'Stop',
  cancel: 'Cancel',
  clear: 'Discard recording',
  unavailable:
    'Check microphone permissions and use HTTPS or localhost in a browser with AudioWorklet.',
  incomplete:
    'Some inputs could not be opened or were interrupted. Check the timing file.',
  metadata: 'Timing and settings (JSON)',
  privacy:
    'The JSON includes the estimated start time and audio settings. Device names and IDs are omitted.',
};

const ru = {
  title: 'Калибровка микрофонов',
  offsets: 'Сравнить время хлопка',
  arrivals:
    'Время прихода звука относительно первого чёткого хлопка. Положительное значение означает задержку. WAV остаются без изменений.',
  reference: 'опорный канал',
  uncertain: 'нет надёжного совпадения',
  note: 'Запись со всех доступных микрофонов до 30 секунд. Получите согласие всех присутствующих. Запись остаётся на устройстве. Браузер может ограничить число входов. Хлопните в ладоши один раз, чтобы сравнить время прихода звука на разных каналах.',
  start: 'Записать со всех микрофонов',
  waiting: 'Подключение микрофонов…',
  recording: 'Идёт запись',
  stop: 'Остановить',
  cancel: 'Отменить',
  clear: 'Удалить запись',
  unavailable:
    'Проверьте доступ к микрофонам. Нужен HTTPS или localhost и браузер с поддержкой AudioWorklet.',
  incomplete:
    'Часть входов недоступна или запись прерывалась. Проверьте файл синхронизации.',
  metadata: 'Синхронизация и параметры (JSON)',
  privacy:
    'В JSON включены примерное время начала записи и параметры звука без названий и идентификаторов устройств.',
};

function button(label, onClick) {
  return h('button', { type: 'button', key: label, onClick }, label);
}

function Downloads({ take, t, clear }) {
  const { files, metadata } = take;
  const [offsets, setOffsets] = useState(null);
  return h(
    'div',
    null,
    h(
      'p',
      null,
      `${(metadata.frames / metadata.sampleRate).toFixed(2)} s · ${metadata.sampleRate} Hz`
    ),
    h(
      'div',
      { className: 'row' },
      files.map(({ filename, label, pcm }) =>
        button(`${label || ''} · ${filename}`, () => {
          const bytes = encodeWav(pcm(), metadata.sampleRate, {
            bitDepth: 32,
            float: true,
          });
          download(new Blob([bytes], { type: 'audio/wav' }), filename);
        })
      )
    ),
    files.length > 1 &&
      !offsets &&
      button(t.offsets, () => setOffsets(measureClapOffsets(take))),
    offsets &&
      h(
        'div',
        { role: 'status' },
        h('p', null, t.arrivals),
        h(
          'ul',
          null,
          offsets.channels.map(({ filename, reason, delayMs }) => {
            const label = reason === 'reference' ? t.reference : t.uncertain;
            return h(
              'li',
              { key: filename },
              filename,
              ' · ',
              reason ? label : `${delayMs.toFixed(2)} ms`
            );
          })
        )
      ),
    h('p', null, t.privacy),
    h(
      'div',
      { className: 'row' },
      button(t.metadata, () =>
        download(
          new Blob(
            [
              JSON.stringify(
                offsets ? { ...metadata, clapOffsets: offsets } : metadata,
                null,
                2
              ),
            ],
            {
              type: 'application/json',
            }
          ),
          'microphones.json'
        )
      ),
      button(t.clear, clear)
    )
  );
}

export function Microphones({ locale }) {
  const t = locale === 'ru' ? ru : en;
  const active = useRef(null);
  const [state, setState] = useState({});
  const stop = () => active.current?.stop();
  useEffect(() => {
    const release = () => {
      const recorder = active.current;
      active.current = null;
      recorder?.stop();
    };
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      release();
    };
  }, []);

  function start() {
    const recorder = calibrationRecorder({
      onUpdate({ inputs, failures }) {
        setState({
          recording: true,
          names: inputs.map(
            ({ number, label }) => `${number}. ${label || 'Mic'}`
          ),
          incomplete:
            failures.length || inputs.some(({ events }) => events.length),
        });
      },
      onFinish(take, error) {
        if (active.current !== recorder) {
          return;
        }
        active.current = null;
        const incomplete =
          take &&
          (take.metadata.failures.length ||
            take.metadata.devices.some(
              ({ events, tracks }) =>
                events.length ||
                !tracks.length ||
                tracks.some(({ gaps }) => gaps.length)
            ));
        setState({
          take,
          incomplete,
          error: error || (take && !take.files.length),
        });
      },
    });
    active.current = recorder;
    setState({ waiting: true });
    recorder.start();
  }

  return h(
    'details',
    {
      onToggle: (event) => {
        if (!event.currentTarget.open) {
          stop();
        }
      },
    },
    h('summary', null, t.title),
    h('p', null, t.note),
    state.waiting || state.recording
      ? button(state.waiting ? t.cancel : t.stop, stop)
      : !state.take && button(t.start, start),
    h(
      'div',
      { role: 'status' },
      state.waiting && t.waiting,
      state.recording &&
        h('p', null, t.recording, ' · ', state.names.join(' · ')),
      Boolean(state.incomplete) && h('p', null, t.incomplete),
      state.error && h('p', null, t.unavailable)
    ),
    state.take &&
      h(Downloads, { take: state.take, t, clear: () => setState({}) })
  );
}
