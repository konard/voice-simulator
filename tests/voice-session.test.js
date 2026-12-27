/** Session state and parameter reductions with controlled decoder snapshots. Unlicense. */
import { describe, expect, it } from 'test-anywhere';
import {
  createVoiceSession as publicSession,
  copyVoice,
  loadVoice,
  planUtterance,
  presetHeadConfig,
  saveVoice,
  synthesize,
} from '../src/index.js';
import { createSession } from '../src/session/voice-session.js';
import { createRecordingWindow } from '../src/session/audio-window.js';
import { sessionPasses } from '../src/session/passes.js';
import { emptyRecognition } from '../src/recognition/recognizer.js';
import { createEvents } from '../src/recognition/recognizer-stream.js';
import {
  controlledRefit,
  phoneObservations,
  refit,
  refineFromPhones,
  uncertaintyFor,
  usableReading,
} from '../src/session/refine.js';
import { parameterChanges } from '../src/session/numerics.js';
import { createSpeakerTracking } from '../src/session/tracking.js';
import { createLivePasses } from '../src/session/live-passes.js';
import { createSessionScheduler } from '../src/session/scheduler.js';
import { channelTargets } from '../src/articulation/plan.js';

const SAMPLE_RATE = 16000;
const head = presetHeadConfig('male');
const voice = { head, preset: 'male' };
const text =
  'A little bird sings in the morning. We heard it again across the green field.';
const samples = synthesize(text, {
  head,
  lang: 'en',
  tier: 'minimal',
  sampleRate: SAMPLE_RATE,
  seed: 1,
}).samples;
const options = { sampleRate: SAMPLE_RATE, languages: ['en'], level: 'low' };
const reading = {
  decoded: {
    ipa: 'batadikutadubi',
    segments: Array.from('batadikutadubi', (ipa) => ({
      ipa,
      kind: 'aiu'.includes(ipa) ? 'vowel' : 'consonant',
      confidence: 0.8,
    })),
  },
};
const adjusted = { ...voice, head: { ...head, pitch: 119 } };
const passes = {
  *fitting() {
    yield;
    return { voice, distance: 2 };
  },
  *inverting(_samples, { voice: start }) {
    yield;
    return {
      voice: start,
      distance: 2,
      reading,
      usable: usableReading(reading.decoded),
    };
  },
  *refining(_samples, { voice: start, stableCount }) {
    yield;
    const changes = parameterChanges(start.head, adjusted.head);
    const stable = stableCount === 1;
    return {
      voice: adjusted,
      reading,
      distance: 1.5,
      changes,
      unchanged: true,
      stable,
      uncertainty: stable ? { pitch: 1 } : null,
    };
  },
  *tracking() {
    yield;
    return { tokens: [], distance: 1.5, samples: new Float32Array() };
  },
};

function openRecognizer() {
  const { emit, on, off } = createEvents();
  return {
    on,
    off,
    push() {},
    reset() {},
    discardVoiceChange() {},
    setVoice(_head, _offsets, _immediate, applied) {
      applied?.();
    },
    flush() {
      const result = emptyRecognition(1);
      emit('final', result);
      return result;
    },
  };
}

function collect(size) {
  const session = createSession(options, { passes, openRecognizer });
  const events = [];
  for (const type of ['state', 'voice', 'partial', 'final', 'syllable']) {
    session.on(type, (value) => events.push({ type, value }));
  }
  for (let i = 0; i < samples.length; i += size) {
    session.push(samples.subarray(i, i + size));
  }
  const recognition = session.flush();
  return { session, events, recognition };
}

function consume(work) {
  for (let step = work.next(); ; step = work.next()) {
    if (step.done) {
      return step.value;
    }
  }
}

describe('voice session', () => {
  let first;
  it('keeps one-shot audio snapshots valid after subsequent pushes and a speaker change', () => {
    const window = createRecordingWindow(8);
    window.push(Float32Array.of(1, 2, 3, 4));
    const prefix = window.read();
    const range = window.read(2, 3);
    window.push(Float32Array.of(5, 6));
    expect(window.end).toBe(6);
    expect(window.read().buffer).toBe(prefix.buffer);
    window.clear();
    expect(window.end).toBe(0);
    window.push(Float32Array.of(7, 8));
    expect(window.read()).toEqual(Float32Array.of(7, 8));
    expect(prefix).toEqual(Float32Array.of(1, 2, 3, 4));
    expect(range).toEqual(Float32Array.of(2, 3));
  });

  it('walks through the states in order with a confident reading', () => {
    first = collect(4096);
    const states = first.events
      .filter(({ type }) => type === 'state')
      .map(({ value }) => value.state);
    expect(states).toEqual([
      'collecting',
      'fitting',
      'inverting',
      'refining',
      'stable',
    ]);
    expect(first.session.converged).toBe(true);
    expect(first.recognition.voice).toEqual(first.session.voice);
    expect(first.session.uncertainty).toEqual({ pitch: 1 });
  });

  it('is deterministic for copied voices and events', () => {
    expect(collect(4096).events).toEqual(first.events);
    expect(collect(160).session.voice).toEqual(first.session.voice);
  });

  it('never raises pass distances and can speak with the copied voice', () => {
    const { session } = first;
    expect(session.history.map(({ distance }) => distance)).toEqual([
      2, 2, 1.5, 1.5,
    ]);
    expect(
      session.speak('Hello.', { tier: 'minimal', seed: 1 }).samples.length
    ).toBeGreaterThan(0);
    session.reset();
    expect(session.state).toBe('collecting');
    expect(session.history).toEqual([]);
    expect(() => session.speak('Hello.')).toThrow('No voice yet');
    expect(publicSession(options).state).toBe('collecting');
    const silent = copyVoice(new Float32Array(800), SAMPLE_RATE, {
      languages: ['en'],
      level: 'low',
    });
    expect(silent.voice).toBe(null);
    expect(silent.passes).toBe(0);
  });

  it('waits for fresh audio when a reading yields no observations', () => {
    const sizes = [];
    const waiting = {
      ...passes,
      *refining(input, context, settings) {
        sizes.push(input.length);
        if (sizes.length === 1) {
          return { wait: true };
        }
        return yield* passes.refining(input, context, settings);
      },
    };
    const session = createSession(options, { passes: waiting, openRecognizer });
    session.push(samples);
    session.flush();
    expect(session.converged).toBe(true);
    expect(sizes.length).toBe(3);
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
    expect(sizes[2]).toBe(sizes[1]);
  });

  it('can seed inversion and pause background work', () => {
    const pending = [];
    const session = createSession(
      {
        ...options,
        voice: saveVoice(voice),
        backgroundShare: 0,
        realtime: true,
        schedule: (fn) => pending.push(fn),
      },
      { passes, openRecognizer }
    );
    session.push(samples.subarray(0, 4 * SAMPLE_RATE));
    expect(session.state).toBe('collecting');
    expect(pending.length).toBe(0);
    session.backgroundShare = 0.25;
    expect(session.state).toBe('inverting');
    expect(pending.length).toBe(1);
    session.backgroundShare = 0;
    session.flush();
    expect(session.voice).toEqual(saveVoice(voice));
    pending[0]();
    expect(session.history.map(({ state }) => state)).toEqual(['inverting']);
  });

  it('discards a scheduled tick after its work has already drained', () => {
    const pending = [];
    const done = [];
    const scheduler = createSessionScheduler(
      { realtime: true, schedule: (fn) => pending.push(fn) },
      (value) => done.push(value)
    );
    scheduler.share = 0.25;
    scheduler.replace(
      (function* () {
        yield;
        return 'completed';
      })()
    );
    scheduler.drain();
    pending[0]();
    expect(done).toEqual(['completed']);
  });
});

describe('voice session reductions', () => {
  const tokens = Array.from({ length: 8 }, (_, i) => ({
    ipa: 'a',
    position: [0.4, -0.5, 0.1],
    f0: [119 + i, 250, 120 + i],
    durationRatio: 0.95 + i / 100,
    tractRatio: 1.01 + i / 100,
  }));

  it('filters octave errors and estimates bounded articulation and parameter spread', () => {
    const result = refit(voice, tokens);
    expect(result.head.pitch).toBe(123);
    expect(result.head.vocalTractLength).toBe(head.vocalTractLength * 1.045);
    expect(result.head.speechRate).toBe(0.985);
    expect(result.articulationOffsets.a.height).toBe(0.15);
    expect(result.articulationOffsets.a.backness).toBe(-0.15);
    expect(Math.abs(result.articulationOffsets.a.rounding - 0.1)).toBeLessThan(
      1e-12
    );
    const uncertainty = consume(uncertaintyFor(voice, tokens));
    expect(uncertainty.pitch).toBeGreaterThan(0);
    expect(uncertainty.vocalTractLength).toBeGreaterThan(0);
  });

  it('halves an uphill step three times and leaves the old estimate on rejection', () => {
    const tried = [];
    const result = consume(
      controlledRefit(
        voice,
        tokens,
        (candidate) => {
          tried.push(candidate.head.pitch);
          return 2;
        },
        1
      )
    );
    expect(tried).toEqual([123, 120.5, 119.25, 118.625]);
    expect(result).toEqual({ candidate: voice, distance: 1 });
  });

  it('checks phone timing independently when the joint step goes uphill', () => {
    const objective = ({ head: h }) =>
      Math.abs(h.pitch - head.pitch) + Math.abs(h.speechRate - 0.985);
    const chosen = consume(
      refineFromPhones(voice, tokens, objective, objective(voice))
    );
    expect(chosen.distance).toBe(0);
    expect(chosen.candidate.head).toEqual({ ...head, speechRate: 0.985 });
    const rejected = consume(refineFromPhones(voice, tokens, () => 2, 1));
    expect(rejected).toEqual({ candidate: voice, distance: 1 });
  });

  it('uses the tracked rate for an independent step after convergence', () => {
    const target = { ...voice, head: { ...head, pitch: 124, speechRate: 0.9 } };
    const objective = ({ head: h }) =>
      Math.abs(h.pitch - head.pitch) + Math.abs(h.speechRate - 0.9);
    const chosen = consume(
      refineFromPhones(voice, tokens, objective, objective(voice), target)
    );
    expect(chosen.candidate.head).toEqual({ ...head, speechRate: 0.9 });
    expect(chosen.distance).toBe(0);
  });

  it('backs off a timing-only correction when the full change overshoots', () => {
    const objective = ({ head: h }) =>
      Math.abs(h.pitch - head.pitch) + (h.speechRate - 0.993) ** 2;
    const chosen = consume(
      refineFromPhones(voice, tokens, objective, objective(voice))
    );
    expect(chosen.candidate.head.speechRate).toBe(
      (head.speechRate + 0.985) / 2
    );
    expect(chosen.distance < objective(voice)).toBe(true);
  });

  it('requires ten confident phones and three distinct vowels', () => {
    const { segments } = reading.decoded;
    expect(usableReading({ segments })).toBe(true);
    expect(usableReading({ segments: segments.slice(0, 9) })).toBe(false);
    expect(
      usableReading({
        segments: segments.map((segment) =>
          segment.ipa === 'u' ? { ...segment, confidence: 0.49 } : segment
        ),
      })
    ).toBe(false);
  });

  it('compares speaker pitch after three voiced seconds', () => {
    const tracker = createSpeakerTracking({
      sampleRate: SAMPLE_RATE,
      halfLife: 30,
      driftFactor: 1.5,
    });
    tracker.start(1, 2);
    tracker.addPitch(
      Array.from({ length: 299 }, (_, i) => ({ f0: 210, time: i / 100 }))
    );
    expect(tracker.pitchChanged(head.pitch)).toBe(false);
    tracker.addPitch([{ f0: 210, time: 2.99 }]);
    expect(tracker.pitchChanged(head.pitch)).toBe(true);
  });

  it('round-trips vowel offsets and changes only the specified vowel targets', () => {
    const articulationOffsets = { a: { height: 0.1, rounding: 0.12 } };
    const file = saveVoice({ ...voice, articulationOffsets });
    expect(loadVoice(JSON.stringify(file)).articulationOffsets).toEqual(
      articulationOffsets
    );
    const options = { head };
    const standard = planUtterance('ˈpa ˈpi', options);
    const adjusted = planUtterance('ˈpa ˈpi', {
      ...options,
      articulationOffsets,
    });
    expect(
      JSON.stringify(
        planUtterance('ˈpa ˈpi', { ...options, articulationOffsets: {} })
      )
    ).toBe(JSON.stringify(standard));
    for (const channel of ['height', 'rounding']) {
      const plain = channelTargets(standard.segments, channel);
      const changed = channelTargets(adjusted.segments, channel);
      expect(
        changed.map(({ value }, i) =>
          i === 3 ? value > plain[i].value : value === plain[i].value
        )
      ).toEqual(changed.map(() => true));
    }
  });
});

it('reuses fit statistics only for the same immutable session snapshot', () => {
  let inverseFilters = 0;
  const settings = {
    ...options,
    language: 'en',
    stages: { audioToIpa: () => ({ ipa: '', segments: [] }) },
    profile(stage) {
      if (stage === 'Inverse filter') {
        inverseFilters++;
      }
    },
  };
  const snapshot = samples.slice(0, 2 * SAMPLE_RATE);
  const invert = (audio) =>
    consume(
      sessionPasses.inverting(audio, { voice, distance: Infinity }, settings)
    ).distance;
  const distance = invert(snapshot);
  expect(Number.isFinite(distance)).toBe(true);
  expect(invert(snapshot)).toBe(distance);
  expect(inverseFilters).toBe(1);
  expect(invert(snapshot.slice())).toBe(distance);
  expect(inverseFilters).toBe(2);
});

it('reuses the default word decode for the same session window and options', () => {
  const settings = { ...options, recognitionEngine: 'js' };
  const snapshot = samples.slice(0, SAMPLE_RATE);
  const invert = (audio, currentVoice) =>
    consume(
      sessionPasses.inverting(
        audio,
        { voice: currentVoice, distance: 1 },
        settings
      )
    ).reading;
  const first = invert(snapshot, voice);
  expect(first.decoded.ipa.length > 0).toBe(true);
  const reused = invert(snapshot, adjusted);
  expect(reused.decoded === first.decoded).toBe(true);
  const fresh = invert(snapshot.slice(), adjusted);
  expect(fresh.decoded === reused.decoded).toBe(false);
  expect(fresh.words).toEqual(reused.words);
  settings.oov = false;
  expect(invert(snapshot, adjusted).decoded === reused.decoded).toBe(false);
});

it('measures vowels from word alignments without an articulation track', () => {
  const settings = { ...options, recognitionEngine: 'js', language: 'en' };
  const input = samples.slice(0, 2 * SAMPLE_RATE);
  const { reading: words } = consume(
    sessionPasses.inverting(input, { voice, distance: 1 }, settings)
  );
  expect(words.decoded.tracks.articulation).toBe(undefined);
  const tokens = consume(phoneObservations(words, voice, settings));
  expect(tokens.some(({ f0 }) => f0?.length > 0)).toBe(true);
  expect(tokens.some(({ tractRatio }) => Number.isFinite(tractRatio))).toBe(
    true
  );
  expect(tokens.some(({ durationRatio }) => durationRatio > 0)).toBe(true);
  const measured = refit(voice, tokens);
  expect(measured.head.pitch === voice.head.pitch).toBe(false);
  expect(measured.articulationOffsets).toEqual({});
});

it('uses recognized word timing and stress for fitting without mode analysis', () => {
  const syllable = { text: 'bird', ipa: 'bɝd', start: 0, end: 0.4, stress: 1 };
  const word = {
    ...syllable,
    language: 'en',
    confidence: 0.9,
    syllables: [syllable],
  };
  const stages = [];
  const result = consume(
    sessionPasses.inverting(
      samples.slice(0, SAMPLE_RATE),
      { voice, distance: 1 },
      {
        ...options,
        includeModeLabels: true,
        stages: {
          audioToIpa: () => reading.decoded,
          ipaToText: () => ({ text: word.text, ipa: word.ipa, words: [word] }),
        },
        profile: (stage) => stages.push(stage),
      }
    )
  );
  expect(result.usable).toBe(true);
  expect(result.reading.words[0].syllables).toEqual([syllable]);
  expect(stages.includes('Modes')).toBe(false);
});

it('fits the full offline take, including audio beyond the first voiced threshold', () => {
  const seen = [];
  const whole = samples.subarray(
    0,
    samples.length - (samples.length % (SAMPLE_RATE / 4))
  );
  const session = createSession(
    { ...options, minVoiced: 0.5 },
    {
      finalOnly: true,
      openRecognizer,
      passes: {
        ...passes,
        *fitting(input) {
          seen.push(input.length);
          return yield* passes.fitting(input);
        },
      },
    }
  );
  session.push(whole);
  expect(seen).toEqual([]);
  session.flush();
  expect(seen).toEqual([whole.length]);
  expect(session.converged).toBe(true);
});

it('requires live drift in the same direction on the same parameter', () => {
  const live = createLivePasses();
  const settings = {
    ...options,
    tolerance: 0.02,
    driftFactor: 1.5,
    halfLife: 0.001,
  };
  const input = new Float32Array(samples.length * 2);
  input.set(samples);
  input.set(samples, samples.length);
  let captured = 0;
  const observe = (reference) => {
    captured += input.length;
    return consume(
      live.passes.tracking(
        input,
        { captured, voice: { head: reference } },
        settings
      )
    );
  };
  live.reset(0);
  const reference = observe(head).candidate.head;
  live.reset(captured);
  const shift = (cm, hz = 0) =>
    observe({
      ...reference,
      vocalTractLength: reference.vocalTractLength + cm,
      pitch: reference.pitch + hz,
    });
  expect(Boolean(shift(-0.5).candidate)).toBe(true);
  expect(Boolean(shift(0.5).candidate)).toBe(true);
  expect(Boolean(shift(0, 15).candidate)).toBe(true);
  expect(shift(0, 15).drift).toBe(true);
});

it('uses the newest accepted fit at a pause after a long phrase', () => {
  let pending;
  let updates = 0;
  const session = createSession(options, {
    passes: {
      ...passes,
      *tracking(samples) {
        yield;
        const end = samples.length / SAMPLE_RATE;
        return { samples, tokens: [{ end, durationRatio: 1 }], distance: 1 };
      },
      *updating() {
        yield;
        const pitch = adjusted.head.pitch + ++updates;
        return {
          voice: { ...adjusted, head: { ...adjusted.head, pitch } },
          distance: 1,
          uncertainty: { pitch: 1 },
        };
      },
    },
    openRecognizer: () => ({
      ...openRecognizer(),
      setVoice(_head, _offsets, _immediate, onApplied) {
        pending = onApplied;
      },
    }),
  });
  session.push(samples);
  session.push(samples);
  expect(updates > 1).toBe(true);
  expect(loadVoice(session.voice).head.pitch).toBe(adjusted.head.pitch);
  pending();
  expect(loadVoice(session.voice).head.pitch).toBe(
    adjusted.head.pitch + updates
  );
  session.flush();
});

it('propagates jackknife folds through the same voiced-time average', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 1,
    driftFactor: 1.5,
  });
  const folds = [-1, -1, 1, 1].map((delta) => ({
    ...head,
    vocalTractLength: head.vocalTractLength + delta,
  }));
  const samples = new Float32Array(3 * SAMPLE_RATE);
  const tokens = [1, 2, 3, 4].map((i) => ({ end: 1 + i / 4, tractRatio: 1 }));
  const update = () =>
    tracker.observe({ samples, tokens, distance: 1 }, voice, samples.length, 2);
  // The latest interval alone has zero spread. The earlier observations
  // still have half the weight when one half-life has elapsed.
  tracker.start(1, 1, { folds });
  expect(
    Math.abs(update().uncertainty.vocalTractLength - Math.sqrt(3) / 2) < 1e-10
  ).toBe(true);
  tracker.start(1, 1);
  expect(update().uncertainty.vocalTractLength).toBe(0);
});

it('preserves prior fold estimates when an interval has no measurement', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 1,
    driftFactor: 1.5,
  });
  const folds = [-1, -1, 1, 1].map((delta) => ({
    ...head,
    vocalTractLength: head.vocalTractLength + delta,
    speechRate: 0.8,
  }));
  tracker.start(1, 1, { folds, measuredRate: 0.8, through: SAMPLE_RATE });
  // A lone consonant supplies no tract measurement, nor does it supply a
  // timing measurement for the fold excluding that consonant. The voice
  // still in use at this point has rate 1.0, which is not an observation.
  const samples = new Float32Array(2 * SAMPLE_RATE);
  const tokens = [{ end: 1.5, durationRatio: 0.8 }];
  const { uncertainty } = tracker.observe(
    { samples, tokens, distance: 1 },
    voice,
    samples.length,
    2
  );
  expect(uncertainty.speechRate).toBeLessThan(1e-10);
  expect(Math.abs(uncertainty.vocalTractLength - Math.sqrt(3))).toBeLessThan(
    1e-10
  );
});

it('counts phones once across convergence and overlapping windows', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 1,
    driftFactor: 1.5,
  });
  const folds = [-1, -1, 1, 1].map((delta) => ({
    ...head,
    vocalTractLength: head.vocalTractLength + delta,
  }));
  tracker.start(1, 1, { folds, count: 5, through: SAMPLE_RATE });
  const samples = new Float32Array(2 * SAMPLE_RATE);
  const tokens = [1, 1.25, 1.5, 1.75, 2].map((end, i) => ({
    end,
    tractRatio: 1 + [2, -1, 1, 1, -1][i] / head.vocalTractLength,
  }));
  const observation = { samples, tokens, distance: 1 };
  const result = tracker.observe(observation, voice, samples.length, 2);
  // The first token belongs to the previous snapshot. The next token
  // has index five (fold one). Omitting it raises that fold's median,
  // cancelling its earlier negative offset. All four offsets cancel.
  expect(result.candidate.head.vocalTractLength).toBe(head.vocalTractLength);
  expect(result.uncertainty.vocalTractLength).toBeLessThan(1e-10);
  expect(tracker.observe(observation, voice, samples.length, 2)).toBe(null);
});

it('keeps the first measured tempo even when the acoustic fit rejected it', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 30,
    driftFactor: 1.5,
  });
  // The first voice was fitted from the syllable count at 1x, while both
  // intervals of aligned phones suggest 0.8x. Only a later accepted step
  // may publish a change to the voice.
  tracker.start(1, 1, { measuredRate: 0.8, through: SAMPLE_RATE });
  const samples = new Float32Array(2 * SAMPLE_RATE);
  const tokens = [{ end: 1.5, durationRatio: 0.8 }];
  const { candidate } = tracker.observe(
    { samples, tokens, distance: 1 },
    voice,
    samples.length,
    2
  );
  expect(voice.head.speechRate).toBe(1);
  expect(candidate.head.speechRate).toBe(0.8);
});

it('weights the first tempo estimate by its voiced duration', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 30,
    driftFactor: 1.5,
  });
  const samples = new Float32Array(3 * SAMPLE_RATE);
  const rate = (start, ratio) => {
    tracker.start(1, start);
    const { candidate } = tracker.observe(
      { samples, tokens: [{ end: 1, durationRatio: ratio }], distance: 1 },
      voice,
      samples.length,
      2
    );
    return candidate.head.speechRate / head.speechRate;
  };
  // Two one-second observations. Only the first has aged one second.
  expect(
    Math.abs(rate(1, 0.8) - (1 - 0.2 / (1 + 2 ** (-1 / 30)))) < 1e-12
  ).toBe(true);
  expect(rate(2, 0.8)).toBe(1);
  expect(rate(1, NaN)).toBe(1);
  expect(rate(0, 1.2)).toBe(1.2);
});

it('keeps the speaker through an isolated formant shift in three voiced seconds', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 30,
    driftFactor: 1.5,
  });
  tracker.start(1, 2);
  tracker.addPitch(Array.from({ length: 300 }, () => ({ f0: head.pitch })));
  const samples = new Float32Array(3 * SAMPLE_RATE);
  const lengths = [16.9, 16.31, 15.77, 15.77];
  const fitted = { ...voice, head: { ...head, vocalTractLength: 17.35 } };
  const changes = lengths.map((tractLength, i) =>
    Boolean(
      tracker.observe(
        { samples, tokens: [], distance: 1, tractLength },
        fitted,
        (18 + i) * SAMPLE_RATE,
        12 + i
      )?.speakerChanged
    )
  );
  expect(changes).toEqual([false, false, false, true]);
});

it('accepts a new tract length when the last voiced second confirms a pitch shift', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 30,
    driftFactor: 1.5,
  });
  tracker.start(1, 2);
  const frames = (f0, length) => Array.from({ length }, () => ({ f0 }));
  tracker.addPitch(frames(head.pitch, 300));
  const observe = (time, tractLength) =>
    tracker.observe(
      {
        samples: new Float32Array(3 * SAMPLE_RATE),
        tokens: [],
        distance: 1,
        tractLength,
      },
      voice,
      time * SAMPLE_RATE,
      time
    );
  expect(observe(5, head.vocalTractLength)).toBe(null);
  tracker.addPitch(frames(210, 100));
  expect(tracker.pitchChanged(head.pitch)).toBe(false);
  expect(observe(6, 16.1)).toBe(null);
  expect(observe(7, 15)).toEqual({ speakerChanged: true });
});

it('tracks tract length independently of errors in the recognised vowels', () => {
  const tracker = createSpeakerTracking({
    sampleRate: SAMPLE_RATE,
    halfLife: 30,
    driftFactor: 1.5,
  });
  const observe = (tractLength, ratio) => {
    tracker.start(1, 2);
    tracker.addPitch(
      Array.from({ length: 300 }, (_, i) => ({ f0: head.pitch, time: i / 100 }))
    );
    return tracker.observe(
      {
        samples: new Float32Array(3 * SAMPLE_RATE),
        tokens: [1, 2, 3].map((end) => ({ end, tractRatio: ratio })),
        distance: 1,
        tractLength,
      },
      voice,
      3 * SAMPLE_RATE,
      5
    );
  };
  expect(Boolean(observe(head.vocalTractLength, 1.15)?.speakerChanged)).toBe(
    false
  );
  expect(observe(head.vocalTractLength * 0.9, 1)?.speakerChanged).toBe(true);
});

it('refines a complete short clip without claiming reliable phone alignment', () => {
  const settings = {
    ...options,
    language: 'en',
    recognitionEngine: 'js',
    preset: 'any',
  };
  const clip = samples.slice(0, 0.6 * SAMPLE_RATE);
  const first = consume(sessionPasses.fitting(clip, {}, settings));
  const result = consume(
    sessionPasses.inverting(clip, { ...first, searchRecording: true }, settings)
  );
  expect(result.usable).toBe(false);
  expect(result.distance < first.distance).toBe(true);
  expect(result.reading.words).toEqual([]);
});
