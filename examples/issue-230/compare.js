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

let selection, frame;
function stop() {
  cancelAnimationFrame(frame);
  for (const a of players) {
    a.pause();
  }
}
for (const player of players) {
  player.onplay = () => {
    for (const other of players) {
      if (player !== other) {
        other.pause();
      }
    }
  };
}
// A timeupdate event alone can come too late for a short word.
async function play(id) {
  stop();
  const a = get(id);
  const { start, end } = selection[id];
  a.currentTime = start / 1000;
  function check() {
    if (a.currentTime >= end / 1000) {
      a.pause();
    } else if (!a.paused) {
      frame = requestAnimationFrame(check);
    }
  }
  try {
    await a.play();
    check();
  } catch (error) {
    if (error.name !== 'AbortError') {
      get('error').textContent = error.message;
    }
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stop();
  }
});
get('hear').onclick = () => play('reference');
get('test').onclick = () => play('model');

function showStats({ text, ipa, reference, model, lsd, mcd }) {
  get('selection').textContent = text ? `${text}  /${ipa}/` : 'Whole phrase';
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
  const offline = key === 'book' && ['LJ001-0004', 'LJ001-0007'].includes(id);
  get('offline').hidden = !offline;
  if (offline) {
    const prefix = `${data}${id}-book-0.19-`;
    get('dry').src = `${prefix}0.wav`;
    get('filtered').src = `${prefix}refine-64.wav`;
  }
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
async function source(player, button, url, signal) {
  if (player.src.startsWith('blob:')) {
    URL.revokeObjectURL(player.src);
  }
  player.removeAttribute('src');
  player.load();
  button.disabled = true;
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
    button.disabled = false;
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
  source(get('reference'), get('hear'), data + original, pending.signal);
  source(get('model'), get('test'), data + simulation, pending.signal);
  get('tracks').href = `${data}annotations/${id}.json.gz`;
  loadPhrase(w);
}
clip.onchange = () => load(selectedId());
phrase.onchange = () => loadPhrase();
load('LJ001-0004', 1, clips['LJ001-0004'].phrases[1].words.length - 1);
