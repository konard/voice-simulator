import {
  createElement as h,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  HISTORY,
  HOP,
  BANDS,
  FLOOR_DB,
  upperHz,
  updateHistory,
  vowelPoint,
  pitchLine,
} from './monitor-analysis.js';
import { path } from './monitor-data.js';

export const audioViews = ['spectrum', 'spectrogram', 'vowels', 'pitch'];

function useHistory(job, time, hidden) {
  const frequency =
    !hidden.includes('spectrum') || !hidden.includes('spectrogram');
  const vowels = !hidden.includes('vowels');
  const period = vowels || !hidden.includes('pitch');
  const rate = job.sampleRate;
  const cache = useMemo(
    () => new Map(),
    [job, rate, frequency, vowels, period]
  );
  const [result, setResult] = useState(null);
  const end = Math.floor(time / HOP + 1e-8);
  useEffect(() => {
    if (!rate || !end || !(period || frequency)) {
      return;
    }
    let handle;
    const update = () => {
      const { frames, pending } = updateHistory(cache, job, end * HOP, {
        frequency,
        vowels,
        period,
      });
      setResult({ cache, frames, end });
      if (pending) {
        handle = requestAnimationFrame(update);
      }
    };
    update();
    return () => cancelAnimationFrame(handle);
  }, [job, rate, end, cache, frequency, vowels, period]);
  return result?.cache === cache && end && Math.abs(result.end - end) <= 1
    ? result.frames
    : null;
}

function line(...items) {
  return h('div', { className: 'vm-line' }, ...items);
}
function trace(d) {
  return h('path', {
    d,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    vectorEffect: 'non-scaling-stroke',
  });
}

function chart(...items) {
  return h(
    'svg',
    {
      className: 'vm-chart',
      viewBox: '0 0 320 140',
      preserveAspectRatio: 'none',
      'aria-hidden': true,
    },
    ...items
  );
}
function Spectrum({ bands, max }) {
  return h(
    'div',
    null,
    line('0 dBFS'),
    chart(trace(path(bands, 320, 0, -140 / FLOOR_DB))),
    line(`${FLOOR_DB} dBFS`, `0 → ${max} Hz`)
  );
}

// Dark blue through cyan to amber. Store the palette once, not per column.
const palette = Array.from({ length: 91 }, (_, i) => {
  const x = i / 90;
  return [12 + 240 * x ** 3, 19 + 215 * x, 43 + 150 * Math.sin(Math.PI * x)];
});
function Spectrogram({ frames, max, t }) {
  const ref = useRef(null);
  useEffect(() => {
    const context = ref.current.getContext('2d');
    if (!context) {
      return;
    }
    const pixels = context.createImageData(HISTORY, BANDS);
    frames.forEach((frame, x) => {
      if (!frame) {
        return;
      }
      for (let y = 0; y < BANDS; y++) {
        const color = palette[Math.round(frame.bands[y] - FLOOR_DB)];
        const offset = 4 * ((BANDS - 1 - y) * HISTORY + x);
        pixels.data[offset] = color[0];
        pixels.data[offset + 1] = color[1];
        pixels.data[offset + 2] = color[2];
        pixels.data[offset + 3] = 255;
      }
    });
    context.putImageData(pixels, 0, 0);
  }, [frames]);
  return h(
    'div',
    null,
    line(`${max} Hz`, `${FLOOR_DB} → 0 dBFS`),
    h('canvas', {
      ref,
      width: HISTORY,
      height: BANDS,
      className: 'vm-chart',
      'aria-label': t.spectrogram,
    }),
    line('0 Hz', `−2 ${t.time} → 0`)
  );
}
function Vowels({ frames }) {
  const current = frames.at(-1)?.formants ?? [];
  return h(
    'div',
    null,
    line('F2 4000 → 0 Hz', 'F1 0 Hz ↓'),
    chart(
      frames.map((frame, i) => {
        const p = frame && vowelPoint(frame.formants);
        if (!p) {
          return null;
        }
        return h('circle', {
          key: i,
          cx: p.x,
          cy: p.y,
          r: i === HISTORY - 1 ? 5 : 3,
          opacity: (i + 1) / HISTORY,
          fill: 'currentColor',
        });
      })
    ),
    line(
      current.length === 2
        ? `F1 ${Math.round(current[0])} · F2 ${Math.round(current[1])} Hz`
        : '—',
      '↓ 1500 Hz'
    )
  );
}
function Pitch({ frames, t }) {
  const current = frames.at(-1)?.pitch;
  return h(
    'div',
    null,
    line('700 Hz', current ? h('b', null, `${current.toFixed(1)} Hz`) : '—'),
    chart(trace(pitchLine(frames))),
    line('50 Hz', `−2 ${t.time} → 0`)
  );
}

export function AudioPlots({ job, time, t, hidden, card }) {
  const frames = useHistory(job, time, hidden);
  const max = upperHz(job.sampleRate);
  const bands = frames?.at(-1)?.bands;
  if (!frames || !frames.some(Boolean)) {
    return h('small', null, t.noAudio);
  }
  return h(
    'div',
    { className: 'vm-pair' },
    card('spectrum', bands ? h(Spectrum, { bands, max }) : t.noAudio),
    card('spectrogram', h(Spectrogram, { frames, max, t })),
    card('vowels', h(Vowels, { frames })),
    card('pitch', h(Pitch, { frames, t }))
  );
}
