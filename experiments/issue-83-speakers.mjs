/** Fit on one utterance, evaluate on other utterances of that speaker. Unlicense. */
import { measureErrors } from './issue-83-recognition.mjs';

export function splitSpeakers(items) {
  const groups = new Map();
  for (const item of items) {
    const key = JSON.stringify([item.lang, item.speaker.id]);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(item);
  }
  return [...groups.values()].filter((rows) => rows.length > 1);
}

const settings = { seed: 1, engine: 'js', tier: 'minimal' };

function fit(api, item) {
  const { voice, converged, history } = api.copyVoice(
    item.samples,
    item.sampleRate,
    { languages: [item.lang], engine: 'js', minVoiced: 0.5 }
  );
  const passes = history.map(({ state, distance }) => ({ state, distance }));
  if (!voice) {
    throw new Error(`No fitted voice for ${item.id}`);
  }
  return { ...api.loadVoice(voice), passes, converged };
}

function read(api, item, { head, articulationOffsets }) {
  const result = api.recognize(item.samples, item.sampleRate, {
    languages: [item.lang],
    engine: 'js',
    level: 'medium',
    voice: head,
    articulationOffsets,
  });
  return measureErrors(api, item, result);
}

function compare(api, item, voice) {
  const { id, lang, text } = item;
  const { head, articulationOffsets } = voice;
  const output = api.synthesize(text, {
    ...settings,
    lang,
    head,
    articulationOffsets,
  });
  const { mcd, lsd, f0, duration } = api.compareRecordings(item, output);
  return {
    id,
    lang,
    mcd,
    lsd,
    f0,
    duration,
    generic: read(api, item, {}),
    fitted: read(api, item, voice),
  };
}

// Match the voiced-frame mask and units in tests/recognition-inversion.test.js.
export function movementErrors(frames, plan, track, ranges, sampleState) {
  const sums = Object.fromEntries(Object.keys(ranges).map((key) => [key, 0]));
  let count = 0;
  for (let i = 0; i < frames.count; i++) {
    if (!frames.speech[i] || frames.periodicity[i] < 0.45) {
      continue;
    }
    const state = sampleState(plan, frames.startTime + i * frames.hop);
    for (const [key, range] of Object.entries(ranges)) {
      const value = (track.channels[key][i] - state[key]) / range;
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid ${key} at frame ${i}`);
      }
      sums[key] += value ** 2;
    }
    count++;
  }
  if (!count) {
    throw new Error('No periodic frames to score');
  }
  return {
    count,
    rmse: Object.fromEntries(
      Object.entries(sums).map(([key, sum]) => [key, Math.sqrt(sum / count)])
    ),
  };
}

function control(api, sampleState, id) {
  const head = api.presetHeadConfig(id);
  const articulationOffsets = {
    æ: { height: 0.09, rounding: 0.06 },
    i: { backness: -0.08 },
  };
  const options = { ...settings, lang: 'en', head, articulationOffsets };
  const text = 'The black cat sat on a mat. We see three green trees.';
  const training = api.synthesize(text, options);
  const voice = fit(api, { ...training, lang: 'en', id });
  const held = 'She ran back to the green field.';
  const item = { ...api.synthesize(held, options), text: held, lang: 'en' };
  const frames = api.analyzeFrames(item.samples, item.sampleRate);
  const codebook = api.buildCodebook(voice.head, {
    size: 5000,
    cache: new Map(),
  });
  const track = api.invertArticulation(frames, { voice: voice.head, codebook });
  const ranges = Object.fromEntries(
    api.CODEBOOK_CHANNELS.map(({ name, min, max }) => [name, max - min])
  );
  const movement = movementErrors(
    frames,
    item.plan,
    track,
    ranges,
    sampleState
  );
  const errors = Object.fromEntries(
    ['pitch', 'vocalTractLength', 'tenseness', 'breathiness', 'speechRate'].map(
      (key) => [key, voice.head[key] - head[key]]
    )
  );
  const offsets = Object.entries(articulationOffsets).flatMap(([ipa, values]) =>
    Object.entries(values).map(([name, expected]) => ({
      ipa,
      name,
      expected,
      measured: voice.articulationOffsets?.[ipa]?.[name] ?? 0,
    }))
  );
  return {
    id,
    errors,
    offsets,
    movement,
    passes: voice.passes,
    converged: voice.converged,
    fitted: read(api, item, voice),
  };
}

export function measureSpeakers(api, sampleState, items) {
  const synthetic = ['male', 'female', 'child'].map((id) =>
    control(api, sampleState, id)
  );
  const speakers = splitSpeakers(items).map(([item, ...others]) => {
    const voice = fit(api, item);
    return {
      training: item.id,
      passes: voice.passes,
      converged: voice.converged,
      held: others.map((other) => compare(api, other, voice)),
    };
  });
  return { synthetic, speakers };
}
