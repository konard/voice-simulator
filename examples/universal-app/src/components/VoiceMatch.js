import { createElement as h, useEffect, useRef, useState } from 'react';
import { AUDIO_TIERS } from '../../../../src/index.js';
import { AUDIO_FILE_ACCEPT, decodeAudio } from '../engine/decode-file.js';

const NO_VOICE = 'No voiced speech found in the recording';

/** Start a microphone recording; resolves to a stop function. */
async function startRecording(onAudio) {
  const stream = await globalThis.navigator.mediaDevices.getUserMedia({
    audio: true,
  });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  let recorder;
  try {
    recorder = new globalThis.MediaRecorder(stream);
    recorder.start();
  } catch (error) {
    release();
    throw error;
  }
  const parts = [];
  recorder.addEventListener('dataavailable', (event) => parts.push(event.data));
  recorder.addEventListener('stop', () => {
    release();
    onAudio(new Blob(parts, { type: recorder.mimeType }));
  });
  return () => {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };
}

function FeatureList({ features, t }) {
  const items = [
    [t.features.pitch, `${features.f0.toFixed(0)} ${t.units.hz}`],
    [t.features.range, `${features.f0Range.toFixed(1)} ${t.units.semitones}`],
    [
      t.features.formants,
      `${features.formants
        .slice(0, 3)
        .map((value) => value.toFixed(0))
        .join(' / ')} ${t.units.hz}`,
    ],
    [t.features.tilt, `${features.h1h2.toFixed(1)} ${t.units.db}`],
    [t.features.noise, `${features.hnr.toFixed(1)} ${t.units.db}`],
    [t.features.rate, `${features.syllableRate.toFixed(1)} ${t.units.rate}`],
  ];
  return h(
    'dl',
    { className: 'match-features' },
    items.map(([label, value]) => [
      h('dt', { key: `${label}-label` }, label),
      h('dd', { key: `${label}-value` }, value),
    ])
  );
}

function MatchResult({ result, t }) {
  return h(
    'div',
    { 'aria-live': 'polite' },
    h(
      'p',
      null,
      `${t.closest}: ${t.presets[result.preset]} · ${t.distance} ${result.distance.toFixed(2)}`
    ),
    h(FeatureList, { features: result.features, t }),
    h(
      'p',
      { className: 'fit-summary' },
      `${t.matchLength} ${result.head.vocalTractLength.toFixed(2)} cm · ${t.matchWidth} ×${result.head.oralWidth.toFixed(2)} · ${t.matchRenders} ${result.renders}`
    ),
    h('small', { className: 'hud-note' }, t.matchApprox)
  );
}

function SourceRow({ busy, recording, t, onFile, onRecord }) {
  return h(
    'div',
    { className: 'row' },
    h(
      'label',
      { className: 'field', htmlFor: 'match-file' },
      h('span', null, t.recording),
      h('input', {
        id: 'match-file',
        type: 'file',
        accept: AUDIO_FILE_ACCEPT,
        disabled: busy || recording,
        onChange: (event) => {
          const [file] = event.target.files;
          if (file) {
            onFile(file, file.name);
          }
        },
      })
    ),
    globalThis.MediaRecorder
      ? h(
          'button',
          { type: 'button', disabled: busy, onClick: onRecord },
          recording ? t.stopRecording : t.record
        )
      : null
  );
}

function useFit({
  head,
  fromEditor,
  renderTier,
  maxRenders,
  audio,
  transcript,
  lang,
  t,
}) {
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const workerRef = useRef(null);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const cancel = () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setProgress(null);
  };

  const match = () => {
    cancel();
    setError('');
    setResult(null);
    const worker = new Worker(
      new URL('../engine/match-worker.js', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;
    worker.addEventListener('message', (event) => {
      const message = event.data;
      if (message.type === 'step') {
        setProgress(message);
        return;
      }
      cancel();
      if (message.type === 'done') {
        setResult(message);
      } else {
        setError(message.message === NO_VOICE ? t.noVoice : message.message);
      }
    });
    worker.addEventListener('error', (event) => {
      cancel();
      setError(event.message);
    });
    worker.postMessage({
      initialHead: fromEditor ? head : undefined,
      renderTier: renderTier || undefined,
      maxRenders,
      samples: audio.samples,
      sampleRate: audio.sampleRate,
      transcript: transcript.trim() || undefined,
      lang: audio.lang ?? (lang === 'auto' ? undefined : lang),
    });
    setProgress({ step: 0, total: maxRenders });
  };

  const busy = progress !== null;
  return { progress, result, setResult, error, setError, busy, match, cancel };
}

function FitActions({
  audio,
  permission,
  setPermission,
  copyLocked,
  fromEditor,
  busy,
  stopRecording,
  cancel,
  match,
  result,
  onHead,
  progress,
  t,
}) {
  const disabled =
    !audio ||
    (!audio.generated && !permission) ||
    (copyLocked && fromEditor) ||
    Boolean(stopRecording);
  return h(
    'div',
    { className: 'fit-controls' },
    audio && !audio.generated
      ? h(
          'label',
          { className: 'toggle' },
          h('input', {
            type: 'checkbox',
            checked: permission,
            disabled: busy,
            onChange: (e) => setPermission(e.target.checked),
          }),
          t.copyConsent
        )
      : null,
    copyLocked && fromEditor
      ? h('small', { className: 'hud-note' }, t.copyConsent)
      : null,
    h(
      'div',
      { className: 'row actions' },
      busy
        ? h('button', { type: 'button', onClick: cancel }, t.cancel)
        : h(
            'button',
            {
              type: 'button',
              className: 'primary',
              disabled,
              onClick: match,
            },
            t.findVoice
          ),
      result
        ? h(
            'button',
            {
              type: 'button',
              disabled,
              onClick: () => onHead(result.head),
            },
            t.applyVoice
          )
        : null
    ),
    busy
      ? h(
          'p',
          { className: 'hud-note', 'aria-live': 'polite' },
          h('progress', {
            max: progress.total,
            value: progress.step,
            'aria-label': t.match,
          }),
          `${t.matching} ${progress.step} / ${progress.total}`
        )
      : null
  );
}

function SearchSettings({
  renderTier,
  setRenderTier,
  maxRenders,
  setMaxRenders,
  fromEditor,
  setFromEditor,
  busy,
  t,
}) {
  return h(
    'div',
    { className: 'fit-settings' },
    h(
      'div',
      { className: 'row' },
      h(
        'label',
        { className: 'field' },
        t.matchTier,
        h(
          'select',
          {
            id: 'match-tier',
            value: renderTier,
            disabled: busy,
            onChange: (e) => setRenderTier(e.target.value),
          },
          h('option', { value: '' }, t.matchDefault),
          AUDIO_TIERS.map(({ name, solver }) =>
            h('option', { key: name, value: name }, `${name} · ${solver}`)
          )
        )
      ),
      h(
        'label',
        { className: 'field' },
        t.matchBudget,
        h(
          'select',
          {
            id: 'match-budget',
            value: maxRenders,
            disabled: busy,
            onChange: (e) => setMaxRenders(Number(e.target.value)),
          },
          [1, 3, 10, 40, 120].map((n) => h('option', { key: n, value: n }, n))
        )
      )
    ),
    h(
      'label',
      { className: 'toggle' },
      h('input', {
        type: 'checkbox',
        checked: fromEditor,
        disabled: busy,
        onChange: (e) => setFromEditor(e.target.checked),
      }),
      t.matchBase
    )
  );
}

/**
 * Copy a voice: load or record speech, find the head whose simulated voice
 * is closest (in a worker) and apply it.
 */
export function VoiceMatch({
  text,
  lang,
  t,
  onHead,
  head,
  spokenAudio,
  copyLocked,
}) {
  const [fromEditor, setFromEditor] = useState(true);
  const [renderTier, setRenderTier] = useState('');
  const [maxRenders, setMaxRenders] = useState(10);
  const [permission, setPermission] = useState(false);
  const [audio, setAudio] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [stopRecording, setStopRecording] = useState(null);
  const [decoding, setDecoding] = useState(false);
  useEffect(() => () => stopRecording?.(), [stopRecording]);
  const { progress, result, setResult, error, setError, busy, match, cancel } =
    useFit({
      head,
      fromEditor,
      renderTier,
      maxRenders,
      audio,
      transcript,
      lang,
      t,
    });
  const load = async (blob, name) => {
    setError('');
    setResult(null);
    setPermission(false);
    setAudio(null);
    setDecoding(true);
    try {
      const decoded = await decodeAudio(await blob.arrayBuffer());
      setAudio({ ...decoded, name });
    } catch {
      setError(t.decodeFailed);
    } finally {
      setDecoding(false);
    }
  };

  const record = async () => {
    if (stopRecording) {
      stopRecording();
      setStopRecording(null);
      return;
    }
    try {
      const stop = await startRecording((blob) => load(blob, t.recorded));
      setStopRecording(() => stop);
      setTranscript((current) => current || text);
    } catch {
      setError(t.micFailed);
    }
  };

  const lastUtterance = () => {
    const source = spokenAudio();
    setResult(null);
    setPermission(false);
    if (!source || source.requiresCopyConsent) {
      setError(source ? t.copyConsent : t.matchMissing);
      setAudio(null);
      return;
    }
    setAudio({ ...source, name: t.matchSpoken, generated: true });
    setTranscript(source.text ?? '');
    setError('');
  };
  return h(
    'section',
    { className: 'panel match-panel', 'aria-labelledby': 'match-title' },
    h('h2', { id: 'match-title' }, t.match),
    h('p', { className: 'hud-note' }, t.matchHint),
    h(SourceRow, {
      busy: busy || decoding,
      recording: Boolean(stopRecording),
      t,
      onFile: load,
      onRecord: record,
    }),
    h(
      'button',
      {
        type: 'button',
        disabled: busy || decoding || Boolean(stopRecording),
        onClick: lastUtterance,
      },
      t.matchSpoken
    ),
    audio
      ? h(
          'p',
          { className: 'hud-note' },
          `${audio.name} · ${(audio.samples.length / audio.sampleRate).toFixed(1)} s`
        )
      : null,
    h(
      'label',
      { className: 'field', htmlFor: 'match-transcript' },
      h('span', null, t.transcript),
      h('textarea', {
        id: 'match-transcript',
        disabled: busy,
        rows: 2,
        maxLength: 2000,
        value: transcript,
        onChange: (event) => setTranscript(event.target.value),
      })
    ),
    h(SearchSettings, {
      renderTier,
      setRenderTier,
      maxRenders,
      setMaxRenders,
      fromEditor,
      setFromEditor,
      busy,
      t,
    }),
    h(FitActions, {
      audio,
      permission,
      setPermission,
      copyLocked,
      fromEditor,
      busy,
      stopRecording,
      cancel,
      match,
      result,
      onHead,
      progress,
      t,
    }),
    result ? h(MatchResult, { result, t }) : null,
    error ? h('p', { className: 'error', role: 'alert' }, error) : null
  );
}
