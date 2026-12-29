/* global document, requestAnimationFrame, cancelAnimationFrame, Option, URL, location */
'use strict';

const data = '../../dev/log/issues/230/pulls/231/data/';
const clips = globalThis.voiceAnnotations;
const get = (id) => document.getElementById(id);
const clip = get('clip');
// Always take file identifiers from the bundled catalogue. The selector
// only chooses an index, even when a browser changes the option text.
const clipIds = Object.keys(clips);
const selectedId = () => clipIds[clip.selectedIndex];
const phrase = get('phrase');
const repeat = get('repeat');
const players = [...document.querySelectorAll('audio')];
const descriptions = {
  yellow: 'Male · Common Voice · Yellow fish',
  apollo: 'Female · Common Voice · Apollo',
  855590: 'Male · Freesound · Time check',
  573225: 'Boy · Freesound · Counting',
  564396: 'Girl · Freesound · Gone',
  librivox: 'Female · LibriVox · The North Wind and the Sun',
};
const normal = (text) => text.toLowerCase().replace(/[.,!]/g, '');
const occurrences = new Map();
for (const [id, { phrases }] of Object.entries(clips)) {
  clip.add(new Option(descriptions[id] ?? `Female · LJ Speech · ${id}`, id));
  phrases.forEach((line, p) =>
    line.words.forEach(({ text, reference }, w) => {
      const key = normal(text);
      if (!occurrences.has(key)) {
        occurrences.set(key, []);
      }
      occurrences.get(key).push({ id, p, w, time: reference.start });
    })
  );
}

let selection, frame, gap, active;
const compare = get('compare');
const status = get('status');
const variant = get('variant');
// The articulated versions use the same word timings as the baseline.
const articulated = new Set([
  'yellow',
  'apollo',
  'LJ001-0005',
  'LJ001-0006',
  'LJ001-0007',
  'LJ001-0008',
  'LJ001-0009',
  'LJ001-0101',
  'LJ001-0102',
  'LJ001-0103',
]);
const fitted = new Map([
  ['apollo', 'apollo-paths.wav'],
  ['yellow', 'yellow-cleaner.wav'],
  ['LJ001-0002', 'LJ001-0002-paths.wav'],
  ['LJ001-0009', 'LJ001-0009-paths.wav'],
]);
const wordTubes = new Map([
  ['LJ001-0004', 'LJ001-0004-book-0.19-tube.wav'],
  ['LJ001-0007', 'LJ001-0007-book-0.19-tube.wav'],
]);
const passageTubes = new Map([
  ['LJ001-0009', 'LJ001-0009-tube.wav'],
  ['LJ001-0102', 'LJ001-0102-tube-5.wav'],
]);
const sideB = () =>
  [
    'model',
    get('offline').hidden ? 'fullFit' : 'paths',
    'articulated',
    'tube',
    'narrated',
  ][variant.selectedIndex];
function rangeFor(player) {
  if (player === 'narrated') {
    return selection.narrated;
  }
  if (player === 'model' || player === 'articulated') {
    return selection.model;
  }
  return selection.reference;
}
const idle = status.textContent;
function updateButtons() {
  get('hear').disabled = !get('reference').src;
  get('test').disabled = !get(sideB()).src;
  compare.disabled = !active && (get('hear').disabled || get('test').disabled);
}
function updateVariant() {
  get('baseline').hidden = [
    'fullFit',
    'articulated',
    'tube',
    'narrated',
  ].includes(sideB());
  get('narration').hidden = sideB() !== 'narrated';
  get('alternative').hidden = sideB() !== 'articulated';
  get('lattice').hidden = sideB() !== 'tube';
  get('guided').hidden = sideB() !== 'fullFit';
  get('bName').textContent = [
    'Text only',
    'Fitted',
    'Articulated',
    'Tube',
    'Narrated',
  ][variant.selectedIndex];
  get('test').setAttribute(
    'aria-label',
    `B ${variant.options[variant.selectedIndex].text} · Play selection`
  );
  const range = rangeFor(sideB());
  get('bTime').textContent = `${range.end - range.start} ms`;
  stop();
}
variant.onchange = updateVariant;

function reset() {
  cancelAnimationFrame(frame);
  clearTimeout(gap);
  gap = null;
  active = null;
  updateButtons();
  get('hear').classList.remove('active');
  get('test').classList.remove('active');
  status.textContent = [
    idle,
    'B fits the recording. The measurements below use the text-only baseline.',
    'B uses text only with revised articulation. The measurements below use the baseline.',
    'B uses a tube driven by pulses fitted to this recording. The table shows the text-only baseline.',
    'B uses text only with new pauses and pitch. The table shows the baseline.',
  ][variant.selectedIndex];
  compare.textContent = '▶ Play A then B';
}
function stop() {
  reset();
  for (const a of players) {
    a.pause();
  }
}
for (const player of players) {
  player.onplay = () => {
    if (player.paused) {
      return;
    }
    if (active && (active.player !== player || gap)) {
      reset();
    }
    for (const other of players) {
      if (player !== other) {
        other.pause();
      }
    }
  };
}
// A timeupdate event alone can come too late for a short word. Check
// ended too, since a word mark may be rounded past the final sample.
async function play(id, both = false) {
  stop();
  const player = get(id);
  const run = { player };
  active = run;
  updateButtons();
  const { start, end } =
    id === 'paths' || (id === 'tube' && !get('offline').hidden)
      ? { start: 0, end: Infinity }
      : rangeFor(id);
  const first = id === 'reference';
  const button = get(first ? 'hear' : 'test');
  button.classList.add('active');
  compare.textContent = '■ Stop';
  status.textContent = first
    ? 'Playing A · Recording'
    : `Playing B · ${get('bName').textContent}`;
  function check() {
    if (active !== run) {
      return;
    }
    if (player.ended || player.currentTime >= end / 1000) {
      player.pause();
      if (both) {
        button.classList.remove('active');
        status.textContent = 'Up next · B';
        gap = setTimeout(() => play(sideB()), 250);
      } else {
        reset();
      }
    } else if (player.paused) {
      reset();
    } else {
      frame = requestAnimationFrame(check);
    }
  }
  try {
    player.currentTime = start / 1000;
    await player.play();
    check();
  } catch (error) {
    if (active === run) {
      reset();
      get('error').textContent = error.message;
    }
  }
}
compare.onclick = () => (active ? stop() : play('reference', true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stop();
  }
});
get('hear').onclick = () => play('reference');
get('test').onclick = () => play(sideB());

function showStats({ text, ipa, reference, model, lsd, mcd }) {
  get('selection').textContent = text ? `${text}  /${ipa}/` : 'Whole phrase';
  get('aTime').textContent = `${reference.end - reference.start} ms`;

  const table = get('values');
  table.replaceChildren();
  for (const [label, value] of [
    ['Range (ms)', (s) => `${s.start}–${s.end}`],
    ['Duration (ms)', (s) => s.end - s.start],
    ['RMS (dBFS)', (s) => s.rms],
    ['Peak (dBFS)', (s) => s.peak],
    ['Voiced (%)', (s) => s.voiced],
    ['Pitch (Hz)', (s) => s.f0],
    ['F1 (Hz)', (s) => s.f1],
    ['F2 (Hz)', (s) => s.f2],
    ['F3 (Hz)', (s) => s.f3],
    ['Centroid (Hz)', (s) => s.centroid],
  ]) {
    const row = table.insertRow();
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = label;
    row.append(name);
    for (const s of [reference, model]) {
      row.insertCell().textContent = value(s) ?? '–';
    }
  }
  get('metrics').textContent =
    `Log-spectral distance ${lsd} dB · Mel-cepstral distance ${mcd}`;
}

function selectVariants(key, id) {
  const offline = key === 'book' && wordTubes.has(id);
  get('offline').hidden = !offline;
  const guided = offline || fitted.has(id);
  get('choice').hidden =
    !guided && !articulated.has(id) && !clips[id].narration;
  variant.options[1].hidden = variant.options[1].disabled = !guided;
  variant.options[2].hidden = variant.options[2].disabled =
    !articulated.has(id);
  variant.options[3].hidden = variant.options[3].disabled =
    !offline && !passageTubes.has(id);
  variant.options[4].hidden = variant.options[4].disabled = !selection.narrated;
  if (variant.selectedOptions[0].disabled) {
    variant.selectedIndex = 0;
  }
  if (offline) {
    get('renderTime').textContent =
      `${selection.reference.end - selection.reference.start} ms`;
    const prefix = `${data}${id}-book-0.19-`;
    get('paths').src = `${prefix}paths.wav`;
    get('pathsLink').href = `${prefix}paths.wav`;
    get('dry').src = `${prefix}0.wav`;
    get('filtered').src = `${prefix}refine-64.wav`;
  }
  updateVariant();
}
function select(w) {
  stop();
  const id = selectedId();
  const p = phrase.selectedIndex;
  const line = clips[id].phrases[p];
  selection = line.words[w] ?? line;
  const controls = get('words');
  for (const [i, button] of [...controls.children].entries()) {
    button.setAttribute('aria-pressed', i === w + 1);
  }
  const key = normal(selection.text ?? '');
  const matches = occurrences.get(key) ?? [];
  get('also').hidden = matches.length < 2;
  repeat.replaceChildren();
  for (const item of matches) {
    const time = (item.time / 1000).toFixed(2);
    const here = item.id === id && p === item.p && w === item.w;
    repeat.add(
      new Option(`${key} · ${item.id} · ${time} s`, item.id, false, here)
    );
  }
  repeat.onchange = () => {
    const item = matches[repeat.selectedIndex];
    load(item.id, item.p, item.w);
  };
  selectVariants(key, id);
  showStats(selection);
}
function loadPhrase(w = -1) {
  const { words } = clips[selectedId()].phrases[phrase.selectedIndex];
  const controls = get('words');
  controls.replaceChildren();
  ['Whole phrase', ...words.map((word) => word.text)].forEach((text, i) => {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => select(i - 1);
    controls.append(button);
  });
  select(w);
}
// Some static servers ignore Range requests. An audio element can report
// a full buffer but reset every seek to zero. Give it a seekable Blob for
// HTTP and keep the native URL for local files (where fetch is blocked).
let pending;
async function source(player, url, signal) {
  if (player.src.startsWith('blob:')) {
    URL.revokeObjectURL(player.src);
  }
  player.removeAttribute('src');
  player.load();
  updateButtons();
  if (!url) {
    return;
  }
  try {
    if (location.protocol === 'file:') {
      player.src = url;
    } else {
      const response = await fetch(url, { signal });
      if (!response.ok) {
        throw new Error(`Could not load ${url}`);
      }
      const file = await response.blob();
      if (signal.aborted) {
        return;
      }
      player.src = URL.createObjectURL(file);
    }
    updateButtons();
  } catch (error) {
    if (!signal.aborted) {
      get('error').textContent = error.message;
    }
  }
}
function load(id, p = 0, w = -1) {
  stop();
  get('error').textContent = '';
  clip.selectedIndex = clipIds.indexOf(id);
  const { original, simulation, phrases } = clips[id];
  phrase.replaceChildren();
  phrases.forEach((line, i) =>
    phrase.add(
      new Option(`${i + 1}. ${line.words.map((word) => word.text).join(' ')}`)
    )
  );
  phrase.selectedIndex = p;
  get('original').href = data + original;
  get('simulation').href = data + simulation;
  pending?.abort();
  pending = new AbortController();
  source(get('reference'), data + original, pending.signal);
  source(get('model'), data + simulation, pending.signal);
  const extra = articulated.has(id)
    ? data + simulation.replace('-fitted.wav', '-articulated.wav')
    : '';
  if (extra) {
    get('extraLink').href = extra;
  }
  source(get('articulated'), extra, pending.signal);
  const narration = clips[id].narration;
  if (narration) {
    get('narrationLink').href = data + narration;
  }
  source(get('narrated'), narration ? data + narration : '', pending.signal);
  const tube = passageTubes.get(id) ?? wordTubes.get(id);
  if (tube) {
    get('tubeLink').href = data + tube;
  }
  source(get('tube'), tube ? data + tube : '', pending.signal);
  const fit = fitted.get(id);
  if (fit) {
    get('guidedLink').href = data + fit;
    get('guideNote').textContent =
      id === 'yellow'
        ? 'Includes background reduction using 400 ms before speech.'
        : 'Fitted to this recording. The dry voice alone sounds different.';
  }
  source(get('fullFit'), fit ? data + fit : '', pending.signal);
  get('tracks').href = `${data}annotations/${id}.json.gz`;
  loadPhrase(w);
}
clip.onchange = () => load(selectedId());
phrase.onchange = () => loadPhrase();
load('LJ001-0004', 1, clips['LJ001-0004'].phrases[1].words.length - 1);
