import { createElement as h, useState, useEffect, useRef } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

const scan = registerPlugin('HeadScan');

const en = {
  title: 'Head scan with voice',
  unavailable:
    'Depth capture requires the native iOS app with TrueDepth or LiDAR. For audio only, use Microphone calibration.',
  instructions:
    'Center your face about 40 cm from the camera. For the rear camera, ask someone to hold the phone. Speak when recording starts. Nearby objects and voices can be captured.',
  consent:
    'Everyone present agrees to a local recording of identifiable depth and voice data. Nothing is uploaded automatically.',
  trueDepth: 'Front · TrueDepth',
  lidar: 'Rear · LiDAR',
  start: 'Scan for 5 seconds',
  waiting: 'Opening camera and microphone…',
  recording: 'Recording · speak now',
  discard: 'Discard',
  share: 'Save or share JSON…',
  frames: 'Depth frames',
  buffers: 'Audio buffers',
  privacy:
    'Only share with a trusted recipient. Discarding here cannot delete exported copies.',
};

const ru = {
  title: 'Сканирование головы с голосом',
  unavailable:
    'Для записи глубины нужно приложение iOS с TrueDepth или LiDAR. Отдельная запись звука доступна в разделе «Калибровка микрофонов».',
  instructions:
    'Держите лицо по центру примерно в 40 см от камеры. Для задней камеры попросите кого-нибудь подержать телефон. Говорите с начала записи. Могут записаться и окружающие предметы и голоса.',
  consent:
    'Все присутствующие согласны на локальную запись карт глубины и голоса, по которым их можно опознать. Автоматической отправки нет.',
  trueDepth: 'Передняя · TrueDepth',
  lidar: 'Задняя · LiDAR',
  start: 'Сканировать 5 секунд',
  waiting: 'Подключение камеры и микрофона…',
  recording: 'Идёт запись · говорите',
  discard: 'Удалить',
  share: 'Сохранить или отправить JSON…',
  frames: 'Кадры глубины',
  buffers: 'Аудиобуферы',
  privacy:
    'Передавайте запись только доверенному лицу. Удаление здесь не затрагивает экспортированные копии.',
};

export function HeadScan({ locale }) {
  const t = locale === 'ru' ? ru : en;
  const [sensors, setSensors] = useState([]);
  const [sensor, select] = useState('');
  const [consent, confirm] = useState(false);
  const [state, update] = useState({});
  const generation = useRef(0);

  useEffect(() => {
    if (
      Capacitor.getPlatform() !== 'ios' ||
      !Capacitor.isPluginAvailable('HeadScan')
    ) {
      return;
    }
    let live = true;
    scan
      .sensors()
      .then(({ sensors: devices }) => {
        if (live) {
          setSensors(devices);
          select(devices[0] || '');
        }
      })
      .catch((error) => update({ error: error.message }));
    const listener = scan.addListener('recording', () => {
      update((current) =>
        current.busy ? { busy: true, recording: true } : current
      );
    });
    return () => {
      live = false;
      generation.current++;
      listener.then((handle) => handle.remove());
      scan.discard();
    };
  }, []);

  async function start() {
    const take = ++generation.current;
    update({ busy: true });
    try {
      const result = await scan.capture({ sensor, consent });
      if (take === generation.current) {
        update({ result });
      }
    } catch (error) {
      if (take === generation.current) {
        update({ error: error.message });
      }
    }
  }

  async function discard() {
    generation.current++;
    confirm(false);
    try {
      await scan.discard();
      update({});
    } catch (error) {
      update({ error: error.message });
    }
  }

  return h(
    'details',
    {
      onToggle: (event) => {
        if (!event.currentTarget.open && state.busy) {
          discard();
        }
      },
    },
    h('summary', null, t.title),
    !sensor && h('p', null, t.unavailable),
    sensor &&
      !state.result &&
      !state.busy &&
      h(
        'div',
        null,
        h('p', null, t.instructions),
        h(
          'select',
          {
            'aria-label': t.title,
            value: sensor,
            onChange: (event) => select(event.target.value),
          },
          sensors.map((id) => h('option', { key: id, value: id }, t[id]))
        ),
        h(
          'label',
          null,
          h('input', {
            type: 'checkbox',
            checked: consent,
            onChange: (event) => confirm(event.target.checked),
          }),
          t.consent
        ),
        h(
          'button',
          { type: 'button', disabled: !consent, onClick: start },
          t.start
        )
      ),
    h(
      'p',
      { role: 'status' },
      state.busy && (state.recording ? t.recording : t.waiting),
      state.result &&
        `${t.frames} · ${state.result.frames} / ${t.buffers} · ${state.result.buffers}`,
      state.error
    ),
    state.result && h('p', null, t.privacy),
    state.result &&
      h(
        'button',
        {
          type: 'button',
          onClick: () =>
            scan
              .share()
              .catch((error) => update({ ...state, error: error.message })),
        },
        t.share
      ),
    (state.busy || state.result) &&
      h('button', { type: 'button', onClick: discard }, t.discard)
  );
}
