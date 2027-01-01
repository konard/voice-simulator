import {
  createElement as h,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ACCENTS,
  AUDIO_TIERS,
  BASE_AUDIO_LEVEL,
  DEFAULT_HEAD,
  HEAD_PARAMETERS,
  LANGUAGES,
  VISUAL_TIERS,
  audioTierIndex,
  createSeed,
  headModelObj,
  presetHeadConfig,
  randomHeadConfig,
  textToIpa,
} from '../../../src/index.js';
import { ExportControls } from './components/ExportControls.js';
import { AcousticsSettings } from './components/AcousticsSettings.js';
import { useLexicons } from './components/Lexicon.js';
import { HeadRecovery } from './components/HeadRecovery.js';
import { HeadScan } from './components/HeadScan.js';
import { Microphones } from './components/Microphones.js';
import { Broadcast } from './components/Broadcast.js';
import { Instrument } from './components/Instrument.js';
import './components/instrument.css';
import { Monitor } from './components/Monitor.js';
import { Workspace } from './components/Workspace.js';
import {
  AnatomyControls,
  CharacterPanel,
} from './components/CharacterPanel.js';
import { HeadEditor } from './components/HeadEditor.js';
import { DEFAULT_ACOUSTICS, listeningSettings } from './engine/listening.js';
import { readTierSetting } from './engine/benchmark-cache.js';
import { PresetSelect, initialPreset } from './components/PresetSelect.js';
import { Recognition } from './components/Recognition.js';
import { VoiceSettings } from './components/VoiceSettings.js';
import { DEFAULT_VOICE_SETTINGS, voiceOptions } from './components/settings.js';
import { VoiceCopy } from './components/VoiceCopy.js';
import { VoiceMatch } from './components/VoiceMatch.js';
import { SpokenText } from './components/SpokenText.js';
import { useSimulator } from './engine/use-simulator.js';
import { detectLocale, strings } from './i18n.js';
import { download } from './download.js';

const repositoryUrl =
  import.meta.env.VITE_REPOSITORY_URL ??
  'https://github.com/konard/voice-simulator';

const THEMES = ['system', 'light', 'dark'];

/** `?debug` shows the long tasks of the device benchmark in the HUD. */
function debugMode() {
  return new URLSearchParams(window.location.search).has('debug');
}

function initialSeed() {
  const params = new URLSearchParams(window.location.search);
  return params.get('seed') || createSeed();
}

function initialTheme() {
  try {
    const stored = localStorage.getItem('theme');
    return THEMES.includes(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function useTheme() {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies.
    }
  }, [theme]);
  const next = () =>
    setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
  return [theme, next];
}

function transcribe(
  text,
  lang,
  accent,
  { accentLevel, weakForms } = {},
  lexicon
) {
  try {
    return textToIpa(text, { lang, accent, accentLevel, weakForms, lexicon });
  } catch (error) {
    return { lang, ipa: '', error: error.message };
  }
}

function Select({ id, label, value, options, onChange }) {
  return h(
    'label',
    { className: 'field', htmlFor: id },
    h('span', null, label),
    h(
      'select',
      { id, value, onChange: (event) => onChange(event.target.value) },
      options.map((option) =>
        h('option', { key: option.value, value: option.value }, option.label)
      )
    )
  );
}

function Toggle({ id, label, checked, onChange }) {
  return h(
    'label',
    { className: 'toggle', htmlFor: id },
    h('input', {
      id,
      type: 'checkbox',
      checked,
      onChange: (event) => onChange(event.target.checked),
    }),
    h('span', null, label)
  );
}

function Meter({ label, tier, load, detail, t }) {
  const percent = Math.round(load * 100);
  return h(
    'div',
    { className: 'meter' },
    h('span', { className: 'meter-label' }, label),
    h('strong', null, tier),
    h(
      'span',
      { className: 'meter-bar', 'aria-hidden': true },
      h('span', {
        className: load > 0.8 ? 'over' : '',
        style: { width: `${Math.min(100, percent)}%` },
      }),
      h('i', { style: { left: '80%' } })
    ),
    h('small', null, `${t.load} ${percent}% · ${t.target}${detail ?? ''}`)
  );
}

/** "Rendering 3D acoustics 42% · plays in 3 s" while rendering ahead. */
function renderingNote({ progress, wait }, t) {
  const percent = Math.floor(progress * 100);
  const seconds = Number.isFinite(wait)
    ? ` · ${t.playsIn} ${Math.ceil(wait)} s`
    : '';
  return `${t.rendering} ${percent}%${seconds}`;
}

function Hud({ status, visual, mode, debug, t }) {
  const audioTier = AUDIO_TIERS[status.audioLevel ?? BASE_AUDIO_LEVEL];
  const solver = status.solver ?? audioTier.solver;
  // The player mode (issue 27) and its underrun count, shown once the
  // player has chosen a mode: "worklet-port · underruns 0".
  const playback = status.audioMode
    ? ` · ${status.audioMode} · ${t.underruns} ${status.underruns ?? 0}`
    : status.underruns
      ? ` · ${t.underruns} ${status.underruns}`
      : '';
  // Tier switches of the running utterance (issue 29): the tier shown
  // above changes when playback reaches each one.
  const underruns =
    playback +
    (status.switches ? ` · ${t.switches} ${status.switches}` : '') +
    (status.overloads ? ` · ${t.overloads} ${status.overloads}` : '') +
    // Main-thread tasks over 50 ms while the device benchmark ran (issue 28).
    (debug ? ` · ${t.longTasks} ${status.longTasks ?? 0}` : '');
  return h(
    'div',
    { className: 'hud', 'aria-live': 'polite' },
    mode !== 'visual'
      ? h(Meter, {
          label: t.audio,
          tier: `${audioTier.name} · ${solver}`,
          load: status.audioLoad ?? 0,
          detail: underruns,
          t,
        })
      : null,
    mode !== 'sound'
      ? h(Meter, {
          label: t.visuals,
          tier: VISUAL_TIERS[visual.level].name,
          load: visual.load,
          t,
        })
      : null,
    status.rendering && mode !== 'visual'
      ? h(
          'small',
          { className: 'hud-note', role: 'status' },
          h('progress', {
            value: status.rendering.progress,
            max: 1,
            'aria-label': t.rendering,
          }),
          renderingNote(status.rendering, t)
        )
      : null
  );
}

function Stage({ simulator, mode, t, locale }) {
  return h(
    'div',
    { className: 'stage-column' },
    h(
      'div',
      { className: `stage stage-${mode}` },
      h('div', { className: 'viewer', ref: simulator.containerRef }),
      simulator.webglError
        ? h('p', { className: 'stage-note' }, t.noWebgl)
        : null,
      h('span', { className: 'phoneme', ref: simulator.phonemeRef }),
      h(Hud, {
        status: simulator.status,
        visual: simulator.visual,
        mode,
        debug: simulator.debug,
        t,
      }),
      h('p', { className: 'stage-hint' }, t.viewerHint),
      h(
        'span',
        { className: 'progress', 'aria-hidden': true },
        h('span', { ref: simulator.progressRef })
      )
    ),
    h(AnatomyControls, { simulator, locale })
  );
}

function SamplePicker({ onPick }) {
  return h(
    'div',
    { className: 'samples' },
    Object.values(LANGUAGES).map((language) =>
      h(
        'button',
        {
          key: language.code,
          type: 'button',
          className: 'chip',
          onClick: () => onPick(language),
        },
        language.native
      )
    )
  );
}

/** Accent choice, shown for languages that have accents (English). */
function AccentSelect({ transcription, onChange, t }) {
  const accents = ACCENTS[transcription.lang];
  if (!accents) {
    return null;
  }
  return h(Select, {
    id: 'speech-accent',
    label: t.accent,
    value: transcription.accent ?? accents[0].code,
    options: accents.map((accent) => ({
      value: accent.code,
      label: t.accents[accent.code] ?? accent.name,
    })),
    onChange: (accent) => onChange({ accent }),
  });
}

/**
 * "Measured 3 days ago · rust" and a button that measures this device
 * again (the silent benchmark of issue 28).
 */
function MeasuredNote({ benchmark, onMeasure, t }) {
  const text = benchmark?.time
    ? `${t.measuredAgo.replace(
        '{n}',
        String(Math.floor((Date.now() - benchmark.time) / 86400000))
      )} · ${benchmark.engine?.name ?? '?'}`
    : t.notMeasured;
  return h(
    'p',
    { className: 'measured-note' },
    h('small', null, text),
    h(
      'button',
      {
        type: 'button',
        className: 'ghost',
        disabled: Boolean(benchmark?.measuring),
        onClick: onMeasure,
      },
      t.measureAgain
    )
  );
}

function AudioDownload({ simulator, copyVoiceActive, copyConsent, t }) {
  return h(ExportControls, {
    t,
    take: simulator.status.utterance,
    disabled:
      !copyConsent &&
      (copyVoiceActive ||
        simulator.engineRef.current?.recordingRequiresCopyConsent),
    onDownload: (preset, includeHead) => {
      if (copyVoiceActive && !copyConsent) {
        return;
      }
      const file = simulator.engineRef.current?.exportAudio(preset, {
        copyConsent,
        includeHead:
          includeHead &&
          simulator.status.utterance ===
            simulator.engineRef.current.status.utterance,
      });
      if (file) {
        download(file.blob, file.fileName);
      }
    },
  });
}

function Narration({ speech, simulator, disabled, t }) {
  if (speech.mode === 'visual') {
    return null;
  }
  return h(
    'details',
    { className: 'settings' },
    h('summary', null, t.narrator),
    h('p', null, t.narratorHint),
    h(
      'button',
      {
        className: 'ghost',
        type: 'button',
        disabled,
        onClick: () =>
          simulator.engineRef.current?.narrate(
            speech.text,
            speech.voice.physics
          ),
      },
      t.narrate
    )
  );
}

function SpeechActions({
  speaking,
  onStop,
  transcription,
  simulator,
  copyVoiceActive,
  copyConsent,
  t,
}) {
  return h(
    'div',
    { className: 'row actions' },
    speaking
      ? h(
          'button',
          { type: 'button', className: 'primary', onClick: onStop },
          t.stop
        )
      : h(
          'button',
          {
            type: 'submit',
            className: 'primary',
            disabled: !transcription.ipa,
          },
          t.speak
        ),
    !speaking &&
      !copyVoiceActive &&
      simulator.engineRef.current?.canReplay &&
      h(
        'button',
        {
          type: 'button',
          onClick: () => simulator.engineRef.current?.replay(),
        },
        t.replay
      ),
    h(AudioDownload, { simulator, copyVoiceActive, copyConsent, t })
  );
}

function SpeechOptions({ speech, update, transcription, t }) {
  return h(
    Fragment,
    null,
    h(
      'div',
      { className: 'row' },
      h(Select, {
        id: 'speech-lang',
        label: t.language,
        value: speech.lang,
        options: [
          { value: 'auto', label: t.auto },
          ...Object.values(LANGUAGES).map((language) => ({
            value: language.code,
            label: `${language.native} (${language.code})`,
          })),
        ],
        onChange: (lang) => update({ lang }),
      }),
      h(Select, {
        id: 'speech-mode',
        label: t.mode,
        value: speech.mode,
        options: ['both', 'sound', 'visual'].map((mode) => ({
          value: mode,
          label: t[mode],
        })),
        onChange: (mode) => update({ mode }),
      })
    ),
    h(
      'div',
      { className: 'row' },
      h(Select, {
        id: 'speech-tier',
        label: t.quality,
        value: speech.tier,
        options: [
          { value: 'auto', label: t.autoQuality },
          ...AUDIO_TIERS.map((tier) => ({
            value: tier.name,
            label: `${tier.name} · ${tier.solver} · ${tier.sampleRate / 1000} kHz`,
          })),
        ],
        onChange: (tier) => update({ tier }),
      }),
      h(AccentSelect, { transcription, onChange: update, t })
    )
  );
}

function QuickVoice({ preset, onPreset, t }) {
  return h(
    'div',
    { className: 'quick-voice' },
    h(PresetSelect, { id: 'speech-preset', preset, t, onChange: onPreset }),
    h(
      'div',
      {
        className: 'voice-shorthand',
        role: 'group',
        'aria-label': t.presetGroups.california,
      },
      [
        'californiaMale',
        'californiaFemale',
        'californiaBoy',
        'californiaGirl',
      ].map((name) =>
        h(
          'button',
          {
            type: 'button',
            key: name,
            'aria-pressed': name === preset,
            onClick: () => onPreset(name),
          },
          t.presets[name].split(' · ').at(-1)
        )
      )
    )
  );
}

function SpeakPanel({
  preset,
  onPreset,
  locale,
  speech,
  setSpeech,
  simulator,
  onSpeak,
  onStop,
  copyVoiceActive,
  copyConsent,
  t,
}) {
  const lexicon = useLexicons();
  const transcription = useMemo(
    () =>
      transcribe(
        speech.text,
        speech.lang,
        speech.accent,
        speech.voice,
        lexicon
      ),
    [speech.text, speech.lang, speech.accent, speech.voice, lexicon]
  );
  const speaking = simulator.status.phase === 'speaking';
  const update = (patch) => setSpeech({ ...speech, ...patch });
  return h(
    'form',
    {
      className: 'panel speak-panel',
      onSubmit: (event) => {
        event.preventDefault();
        onSpeak();
      },
    },
    h(QuickVoice, { preset, onPreset, t }),
    h(
      'label',
      { className: 'field', htmlFor: 'speech-text' },
      h('span', null, t.text),
      h('textarea', {
        id: 'speech-text',
        rows: 3,
        maxLength: 2000,
        value: speech.text,
        onChange: (event) => update({ text: event.target.value }),
      })
    ),
    h(SpeechActions, {
      speaking,
      onStop,
      transcription,
      simulator,
      copyVoiceActive,
      copyConsent,
      t,
    }),
    simulator.status.reused > 0
      ? h(
          'small',
          { className: 'replay-note', role: 'status' },
          locale === 'ru'
            ? 'Повторно использовано фрагментов'
            : 'Reused from the last renders',
          ` · ${simulator.status.reused} / ${simulator.status.clips}`
        )
      : null,
    h(Narration, {
      speech,
      simulator,
      disabled: speaking || copyVoiceActive || !transcription.ipa,
      t,
    }),
    h(SamplePicker, {
      onPick: (language) =>
        update({ text: language.sample, lang: language.code }),
    }),
    h(
      'p',
      { className: 'ipa', lang: 'und-fonipa' },
      h('span', null, `${t.ipa} [${transcription.lang}]`),
      h('bdi', null, transcription.error ?? `/${transcription.ipa}/`)
    ),
    h(SpokenText, {
      key: simulator.status.utterance,
      rootRef: simulator.spokenRef,
      text: simulator.status.text ?? '',
      lang: simulator.status.lang,
      timeline: simulator.status.timeline,
      t,
    }),
    h(SpeechOptions, { speech, update, transcription, t }),
    h(VoiceSettings, {
      settings: speech.voice,
      onChange: (voice) => update({ voice }),
      t,
    }),
    h(MeasuredNote, {
      benchmark: simulator.status.benchmark,
      onMeasure: () => simulator.engineRef.current?.measureAgain(),
      t,
    }),
    h(
      'div',
      { className: 'row toggles' },
      h(Toggle, {
        id: 'animate-mouth',
        label: t.animateMouth,
        checked: speech.animateMouth,
        onChange: (animateMouth) => update({ animateMouth }),
      }),
      h(Toggle, {
        id: 'show-field',
        label: t.showField,
        checked: speech.showField,
        onChange: (showField) => update({ showField }),
      })
    ),
    simulator.status.error
      ? h('p', { className: 'error', role: 'alert' }, simulator.status.error)
      : null
  );
}

function EditorPanel({
  head,
  seed,
  preset,
  locale,
  t,
  onHead,
  onAdjust,
  onSeed,
  onPreset,
  exportDisabled,
}) {
  return h(
    'section',
    { className: 'panel editor-panel', 'aria-labelledby': 'editor-title' },
    h(
      'div',
      { className: 'editor-header' },
      h('h2', { id: 'editor-title' }, t.head),
      h(
        'label',
        { className: 'seed', htmlFor: 'head-seed' },
        h('span', null, t.seed),
        h('input', {
          id: 'head-seed',
          value: seed,
          spellCheck: false,
          onChange: (event) => onSeed(event.target.value),
        })
      ),
      h(
        'button',
        { type: 'button', onClick: () => onSeed(createSeed()) },
        t.randomize
      ),
      h(PresetSelect, { preset, t, onChange: onPreset }),
      h(
        'button',
        {
          type: 'button',
          onClick: () =>
            onHead(
              preset === 'any' ? { ...DEFAULT_HEAD } : presetHeadConfig(preset)
            ),
        },
        t.reset
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () =>
            download(
              new Blob([headModelObj(head, { lod: 3 })], { type: 'model/obj' }),
              `head-${seed || 'custom'}.obj`
            ),
        },
        t.exportObj
      )
    ),
    h(HeadRecovery, { t, onHead }),
    h(HeadEditor, {
      head,
      preset,
      locale,
      t,
      onChange: (key, value) => onAdjust({ ...head, [key]: value }),
      onHead,
      exportDisabled,
    })
  );
}

function AppHeader({ theme, nextTheme, t }) {
  return h(
    'header',
    { className: 'app-header' },
    h(
      'div',
      null,
      h('p', { className: 'eyebrow' }, t.eyebrow),
      h('h1', { id: 'app-title' }, t.title),
      h('p', { className: 'lead' }, t.lead)
    ),
    h(
      'nav',
      { className: 'header-links' },
      h(
        'button',
        { type: 'button', className: 'ghost', onClick: nextTheme },
        `${t.theme}: ${t.themes[theme]}`
      ),
      h(
        'a',
        { href: repositoryUrl, target: '_blank', rel: 'noreferrer' },
        'GitHub'
      )
    )
  );
}

function voiceAccentOptions(voice, fallback) {
  const accent = voice?.accent;
  return typeof accent === 'string'
    ? { accent }
    : { accent: accent?.code ?? fallback, accentLevel: accent?.strength };
}

/** The last utterance for the recognition panel, or null. */
function spokenAudio(engine) {
  const recording = engine?.recording();
  return (
    recording && {
      ...recording,
      text: engine.status.text,
      lang: engine.status.lang,
      requiresCopyConsent: engine.recordingRequiresCopyConsent,
    }
  );
}

/**
 * The VoiceEngine.speak request of the speech settings: a copied voice's
 * accent strength wins over the accent level setting.
 */
function speechRequest({ text, lang, accent, mode, voice: settings }, voice) {
  const accentOptions = voiceAccentOptions(voice, accent);
  return {
    text,
    lang,
    mode,
    ...voiceOptions(settings),
    ...accentOptions,
    accentLevel: accentOptions.accentLevel ?? settings.accentLevel,
    articulationOffsets: voice?.articulationOffsets,
    requiresCopyConsent: Boolean(voice),
  };
}

function recognitionVoice(speech, voice, copiedVoice) {
  return copiedVoice
    ? null
    : {
        ...voiceOptions(speech.voice),
        ...voice,
        accent: speech.accent,
        accentLevel: speech.voice.accentLevel,
      };
}

function initialSpeech(locale) {
  return {
    text: LANGUAGES[locale].sample,
    lang: 'auto',
    accent: 'en-US',
    mode: 'both',
    // 'auto': the most detailed tier this device renders in real time with
    // 20% headroom, measured on the CPU and on WebGPU; or a tier name. Kept
    // for the next visit (VoiceEngine.setTier).
    tier: readTierSetting(),
    animateMouth: true,
    showField: true,
    voice: { ...DEFAULT_VOICE_SETTINGS },
  };
}

function useEditableHead() {
  const [seed, setSeed] = useState(initialSeed);
  const [preset, setPreset] = useState(initialPreset);
  const [head, setHead] = useState(() => randomHeadConfig(seed, { preset }));
  const [copiedVoice, setCopiedVoice] = useState(null);
  const [copyConsent, setCopyConsent] = useState(false);
  const changeSeed = (value, nextPreset = preset) => {
    setCopiedVoice(null);
    setSeed(value);
    setHead(randomHeadConfig(value || 1, { preset: nextPreset }));
  };
  const adjustHead = (next) => {
    setHead(next);
    setSeed('');
  };
  const editHead = (next, selection) => {
    setCopiedVoice(null);
    setHead(next);
    setSeed(selection?.seed ?? '');
    if (selection) {
      setPreset(selection.preset);
    }
  };
  const showCopiedVoice = useCallback((next) => {
    setCopiedVoice(next);
    setHead((previous) =>
      HEAD_PARAMETERS.every(({ key }) => previous[key] === next.head[key])
        ? previous
        : next.head
    );
    setSeed('');
  }, []);
  const restoreHead = () => () => {
    setCopiedVoice(copiedVoice);
    setHead(head);
    setSeed(seed);
    setPreset(preset);
  };

  return {
    head,
    seed,
    preset,
    setPreset,
    copiedVoice,
    copyConsent,
    setCopyConsent,
    changeSeed,
    adjustHead,
    editHead,
    showCopiedVoice,
    restoreHead,
  };
}

function studioPanels({
  simulator,
  locale,
  head,
  copyConsent,
  copiedVoice,
  onSpeak,
  onPlay,
}) {
  return {
    monitor: h(Monitor, {
      frameRef: simulator.frameRef,
      engineRef: simulator.engineRef,
      head,
      locale,
    }),
    instrument: h(Instrument, {
      locale,
      onPlay,
      onStop: () => simulator.engineRef.current?.stop(),
    }),
    broadcast: h(
      'section',
      { className: 'panel capture' },
      h(Broadcast, {
        engineRef: simulator.engineRef,
        viewerRef: simulator.viewerRef,
        locale,
        onSpeak,
        disabled:
          !copyConsent &&
          (Boolean(copiedVoice) ||
            simulator.engineRef.current?.recordingRequiresCopyConsent),
      }),
      h(Microphones, { locale }),
      h(HeadScan, { locale })
    ),
  };
}

function useStudioSimulator(speech, listening, head) {
  const debug = useMemo(debugMode, []);
  return useSimulator({
    listening,
    head,
    mode: speech.mode,
    animateMouth: speech.animateMouth,
    showField: speech.showField,
    tier: speech.tier === 'auto' ? null : audioTierIndex(speech.tier),
    debug,
  });
}

export function App() {
  const locale = useMemo(() => detectLocale(), []);
  const t = strings(locale);
  const [theme, nextTheme] = useTheme();
  const {
    head,
    seed,
    preset,
    setPreset,
    copiedVoice,
    copyConsent,
    setCopyConsent,
    changeSeed,
    adjustHead,
    editHead,
    showCopiedVoice,
    restoreHead,
  } = useEditableHead();
  const [speech, setSpeech] = useState(() => initialSpeech(locale));
  const [acoustics, setAcoustics] = useState(() => ({ ...DEFAULT_ACOUSTICS }));
  const listening = useMemo(() => listeningSettings(acoustics), [acoustics]);
  const simulator = useStudioSimulator(speech, listening, head);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t.title;
  }, [locale, t.title]);

  const changePreset = (next) => {
    setPreset(next);
    changeSeed(seed || createSeed(), next);
  };
  const speak = (
    next,
    voice = copiedVoice,
    nextHead = head,
    performance = {}
  ) =>
    simulator.engineRef.current?.speak({
      ...speechRequest(next, voice),
      head: nextHead,
      seed: voice ? '' : seed,
      ...listening,
      ...performance,
    });
  const speakBack = (text, lang) => {
    const next = { ...speech, text, lang };
    setSpeech(next);
    speak(next);
  };

  return h(
    'main',
    { className: 'app-shell' },
    h(AppHeader, { theme, nextTheme, t }),
    h(Workspace, {
      locale,
      stage: h(Stage, { simulator, mode: speech.mode, t, locale }),
      panels: {
        speak: h(SpeakPanel, {
          preset,
          onPreset: changePreset,
          locale,
          speech,
          setSpeech,
          simulator,
          t,
          copyVoiceActive: Boolean(copiedVoice),
          copyConsent,
          onSpeak: () => speak(speech),
          onStop: () => simulator.engineRef.current?.stop(),
        }),
        ...studioPanels({
          simulator,
          locale,
          head,
          copyConsent,
          copiedVoice,
          onSpeak: () => speak(speech),
          onPlay: (request) => speak(speech, copiedVoice, head, request),
        }),
        face: h(CharacterPanel, {
          simulator,
          head,
          t,
          locale,
          onHead: adjustHead,
        }),
        editor: h(EditorPanel, {
          head,
          seed,
          preset,
          locale,
          t,
          onHead: editHead,
          onAdjust: adjustHead,
          exportDisabled: Boolean(copiedVoice && !copyConsent),
          onSeed: changeSeed,
          onPreset: changePreset,
        }),
        acoustics: h(AcousticsSettings, {
          acoustics,
          head,
          engine: simulator.status.engine,
          t,
          onChange: setAcoustics,
        }),
        match: h(VoiceMatch, {
          text: speech.text,
          lang: speech.lang,
          t,
          head,
          onHead: adjustHead,
          spokenAudio: () => spokenAudio(simulator.engineRef.current),
          copyLocked: Boolean(copiedVoice && !copyConsent),
        }),
        listen: h(Recognition, {
          locale,
          t,
          onSpeakBack: speakBack,
          spokenAudio: () => spokenAudio(simulator.engineRef.current),
          synthesisVoice: recognitionVoice(
            speech,
            { ...listening, head, seed },
            copiedVoice
          ),
        }),
        copy: h(VoiceCopy, {
          t,
          locale,
          benchmarkTier: AUDIO_TIERS[simulator.status.benchmark?.level]?.name,
          tier: AUDIO_TIERS[simulator.status.audioLevel]?.name,
          consent: copyConsent,
          setConsent: setCopyConsent,
          onBegin: restoreHead,
          onHead: showCopiedVoice,
          onSpeak: (voice) => {
            showCopiedVoice(voice);
            return speak(speech, voice, voice.head);
          },
        }),
      },
    })
  );
}
