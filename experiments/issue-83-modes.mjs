/** Measure controlled speaking and listening modes at fixed gain. Unlicense. */
import assert from 'node:assert/strict';
import { ACCENTS, EMOTION_PRESETS, markProsody } from '../src/index.js';
import { TUNE_LABELS } from '../src/markup/modes.js';
import { BASELINE_TEXT } from '../src/recognition/mode-baseline.js';
import { LABELS, recognize } from '../tests/helpers/recognition-modes.js';
import { render, measure } from '../tests/helpers/prosody-material.js';
import { spanLevel, vowelNpvi } from '../tests/helpers/accent-measures.js';

function test(language, text, options = {}) {
  const item = render(text, language, 'male', {
    markup: true,
    headroom: 12,
    ...options,
  });
  const { audio, result } = item;
  assert.ok(audio.samples.length && audio.samples.every(Number.isFinite));
  assert.deepEqual(audio.warnings, []);
  const measured = measure(item);
  const prosody = markProsody(result, measured);
  // Supply measured sentence marks and the timed words, never the input
  // utterance's tune or expressive markup.
  const modes = recognize({ ...audio, ipa: prosody.ipa }, language).modes;
  const marks = new Set([
    ...prosody.modes.map((m) => m.tune ?? m.notation),
    ...modes.map((m) => m.emotion?.name ?? m.notation),
  ]);
  const voiced = Array.from(measured.pitch.f0.subarray(0, measured.pitch.count))
    .filter((hz) => hz > 0)
    .sort((a, b) => a - b);
  const level = spanLevel(audio, 0, audio.duration);
  assert.ok(Number.isFinite(level) && level > -100);
  return [
    audio.duration.toFixed(3),
    level.toFixed(2),
    voiced.length ? voiced[Math.floor(voiced.length / 2)].toFixed(1) : '—',
    vowelNpvi(audio).toFixed(1),
    [...marks].filter(Boolean).join(' ').replaceAll('|', '\\|') || '—',
  ];
}

const rows = [];
function add(group, label, lang, text, options) {
  rows.push([group, label, lang, ...test(lang, text, options)]);
}
for (const tune of TUNE_LABELS) {
  const lang = tune.startsWith('IK') ? 'ru' : 'en';
  add('Tune', tune, lang, `[tune ${tune}]${BASELINE_TEXT[lang]}[/tune]`);
}
for (const [label, lang, text] of [
  ['List', 'en', 'Apples, pears and plums.'],
  ['Aside', 'en', 'The train (as you know) leaves at seven.'],
  ['Alternative', 'en', 'Tea or coffee?'],
  ['Tag', 'en', "You are coming, aren't you?"],
  ['Lexical tones', 'zh', '你好世界。'],
  ['Pitch accents', 'hi', 'नमस्ते दुनिया।'],
  ['Stress', 'en', 'Please remember tomorrow.'],
  ['Focus', 'en', 'The *train* leaves at seven.'],
]) {
  add('Phrase', label, lang, text);
}
for (const [lang, accents] of Object.entries(ACCENTS)) {
  for (const { code, kind } of accents) {
    add(kind, code, lang, BASELINE_TEXT[lang], { accent: code });
  }
}
add('Control', 'normal', 'en', BASELINE_TEXT.en);
for (const label of LABELS) {
  add('Voice', label, 'en', `{${label} ðə ˈtɹeɪn ˈlivz ət ˈsɛvən ${label}} .`, {
    ipa: true,
  });
}
for (const label of ['crescendo', 'diminuendo']) {
  add(
    'Effort',
    label,
    'en',
    `[${label}]one two three four five six[/${label}]`
  );
}
for (const label of Object.keys(EMOTION_PRESETS)) {
  add('Expression', label, 'en', `[${label}]${BASELINE_TEXT.en}[/${label}]`);
}

console.log(`# Controlled speech modes

Reproduce with \`node experiments/issue-83-modes.mjs\` using the JS engine,
male preset, minimal tier, 12 dB headroom and seed 1. These ${rows.length}
renders measure the acoustic effect of the speaking controls. RMS includes
silence. F0 is the median of frames with positive pitch. Rhythm is the
normalized pairwise variability index of the planned vowel durations.

The last column lists the distinct marks returned by prosody and mode
recognition using the known voice and aligned words and phones. A dash
means no explicit mark was returned. A mark can cover part of a phrase.
No accent classifier is involved. These readings do not establish that a
listener could identify the controls. The [verification table](issue-83-verification.md#gap-table)
also covers tests for tones, stress, pauses, laughter and breathing.

| Group | Input | Language | Seconds | RMS (dBFS) | F0 (Hz) | Rhythm | Returned marks |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |`);
for (const row of rows) {
  console.log(`| ${row.join(' | ')} |`);
}
