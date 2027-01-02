import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import { VoiceEngine } from '../examples/universal-app/src/engine/voice-engine.js';
import { createWorkerHandler } from '../src/engine/worker-protocol.js';
import { reviewTier } from '../examples/universal-app/src/components/monitor-data.js';
import { AUDIO_TIERS, audioTierIndex } from '../src/index.js';

function setup() {
  let listener;
  const posted = [];
  const worker = {
    postMessage(message) {
      if (message.type === 'speak') {
        posted.push(message);
      }
    },
    addEventListener(type, callback) {
      if (type === 'message') {
        listener = callback;
      }
    },
    terminate() {},
  };
  const engine = new VoiceEngine({ createWorker: () => worker });
  engine.player = {
    time: () => engine.player.cursor,
    cursor: 0,
    unlock() {},
    begin() {
      this.played = [];
    },
    push(start, samples) {
      this.played.push({ start, samples });
    },
    end() {},
    stalled: () => false,
    stop() {},
    underruns: 0,
  };
  const reply = (data) => listener({ data });
  const handle = createWorkerHandler((message, transfer) =>
    reply(globalThis.structuredClone(message, { transfer }))
  );
  async function render(request) {
    const first = posted.length;
    const job = await engine.speak(request);
    for (let index = first; index < posted.length; index++) {
      await handle(posted[index]);
    }
    assert.equal(engine.status.error, null);
    assert.equal(job.finished, true);
    assert.deepEqual(engine.player.played, job.chunks);
    return job;
  }
  return { engine, posted, reply, render };
}

const input = {
  text: 'Hi. One. Yes.',
  physics: 'continuous',
  mode: 'both',
  head: {},
  seed: '1',
  lang: 'en',
  engine: 'js',
};

it('replays PCM with pressure fields and renders only an edited sentence', async () => {
  const { engine, posted, render } = setup();
  engine.setTier(audioTierIndex('telephone'));
  const original = await render(input);
  assert.equal(posted.length, 3);
  const field = engine.frame().field;
  assert.ok(field?.pressure.length);
  const before = engine.recording();
  engine.player.cursor = original.plan.duration + 1;
  engine.frame();
  assert.equal(original.fields[0].field, null);
  assert.equal(original.plan.physics, 'continuous');
  assert.equal(posted[0].physics, 'continuous');
  assert.deepEqual(original.plan.head, original.clips[0].plan.head);
  engine.player.cursor = 0;
  const replay = await render({ ...input, mode: 'sound' });
  assert.equal(replay.reused, 3);
  assert.equal(posted.length, 3);
  assert.deepEqual(engine.recording(), before);
  assert.deepEqual(engine.frame().field, field);
  assert.ok(engine.wav().size > before.samples.length);

  const edited = { ...input, text: 'Hi. Eleven. Yes.' };
  const partial = await render(edited);
  assert.equal(posted.length, 4);
  assert.equal(partial.reused, 2);
  assert.equal(
    partial.timeline.words[2].sourceStart,
    edited.text.indexOf('Yes')
  );
  engine.player.cursor = partial.timeline.words[2].start;
  assert.equal(engine.frame().speaking, true);
  const third = partial.clips[2];
  engine.player.cursor = third.audioAt + 0.1;
  const frame = engine.frame();
  assert.ok(Math.abs(frame.time - third.at - 0.1) < 1e-8);
  assert.ok(Math.abs(frame.state.time - 0.1) < 1e-8);
  const fresh = setup();
  fresh.engine.setTier(audioTierIndex('telephone'));
  await fresh.render(edited);
  assert.deepEqual(engine.recording(), fresh.engine.recording());
  assert.deepEqual(engine.frame().timeline, fresh.engine.job.timeline);
  assert.equal(partial.totalSamples, engine.recording().samples.length);
  engine.dispose();
  fresh.engine.dispose();
});

it('reuses both neighbours of an edited clause with the fresh render clock', async () => {
  const cached = setup();
  const fresh = setup();
  const request = { ...input, text: 'Hi, eleven, yes.' };
  for (const { engine } of [cached, fresh]) {
    engine.setTier(audioTierIndex('telephone'));
  }
  await cached.render({ ...input, text: 'Hi, one, yes.' });
  const edited = await cached.render(request);
  const full = await fresh.render(request);
  assert.equal(edited.reused, 2);
  assert.equal(cached.posted.length, 4);
  assert.deepEqual(edited.timeline, full.timeline);
  assert.deepEqual(cached.engine.recording(), fresh.engine.recording());
  cached.engine.dispose();
  fresh.engine.dispose();
});

it('replays the original adaptive tier events without teaching the governor twice', async () => {
  const { engine, posted, reply } = setup();
  engine.setTier(null);
  const request = { ...input, ipa: true, text: 'ˈma' };
  const { id, level } = await engine.speak(request);
  reply({
    id,
    type: 'start',
    sampleRate: 8000,
    totalSamples: 1600,
    solver: 'waveguide',
  });
  reply({
    id,
    type: 'tier',
    level: level + 1,
    at: 0.1,
    solver: 'waveguide',
    reason: 'headroom',
  });
  reply({
    id,
    type: 'chunk',
    start: 0,
    samples: new Float32Array(1600),
    load: 1,
  });
  reply({ id, type: 'end', level: level + 1 });
  engine.governor.level = 0;
  await engine.speak(request);
  assert.equal(posted.length, 1);
  assert.equal(engine.status.audioLevel, level);
  engine.player.cursor = 0.12;
  engine.frame();
  assert.equal(engine.status.audioLevel, level + 1);
  assert.equal(engine.governor.level, 0);
  assert.equal(engine.job.tiers.length, 0);
  assert.equal(reviewTier(engine.job, 0.09), AUDIO_TIERS[level]);
  assert.equal(reviewTier(engine.job, 0.1), AUDIO_TIERS[level + 1]);
  engine.dispose();
});

it('keeps continuous listener state together and invalidates stale, cancelled and consent-sensitive takes', async () => {
  const { engine, posted, reply } = setup();
  const request = { ...input, microphone: { distance: 1 } };
  const { id, clips } = await engine.speak(request);
  assert.equal(clips.length, 1);
  reply({ id, type: 'start', sampleRate: 8000, totalSamples: 32 });
  reply({
    id,
    type: 'chunk',
    start: 0,
    samples: new Float32Array(16),
    load: 1,
  });
  engine.stop();
  reply({ id, type: 'end' });
  const other = await engine.speak(request);
  assert.equal(posted.length, 2);
  reply({ id: other.id, type: 'start', sampleRate: 8000, totalSamples: 32 });
  reply({
    id: other.id,
    type: 'chunk',
    start: 0,
    samples: new Float32Array(32),
    load: 1,
  });
  reply({ id: other.id, type: 'end' });
  await engine.speak({ ...request, seed: '2' });
  await engine.speak({ ...request, source: 'folds' });
  await engine.speak({ ...request, head: { speechRate: 1.3 } });
  await engine.speak({ ...request, requiresCopyConsent: true });
  assert.equal(posted.length, 6);
  assert.equal(engine.recordingRequiresCopyConsent, true);
  engine.dispose();
});

it('does not resume a cancelled speech request after transcription finishes', async () => {
  const { engine, posted } = setup();
  const pending = engine.speak(input);
  engine.stop();
  assert.equal(await pending, null);
  assert.equal(engine.job, null);
  assert.equal(engine.speechFrom, null);
  assert.equal(posted.length, 0);
  engine.dispose();
});

it('keeps a repeated sentence only once, and rebuilds highlights after a reorder', async () => {
  const { engine, posted, render } = setup();
  engine.setTier(audioTierIndex('telephone'));
  const request = { ...input, text: 'One. Hi. One.' };
  await render(request);
  assert.equal(posted.length, 2);
  const other = await render({ ...request, text: 'Hi. One. One.' });
  assert.equal(posted.length, 2);
  assert.deepEqual(
    other.timeline.words.map((word) => word.sourceStart),
    [0, 4, 9]
  );
  engine.dispose();
});

it('reuses repeated audio after its pressure field leaves the cache during synthesis', async () => {
  const { engine, posted, reply } = setup();
  engine.setTier(null);
  const job = await engine.speak({ ...input, text: 'One. Two. One.' });
  const send = (value, level) => {
    const samples = new Float32Array(16).fill(value);
    reply({
      id: job.id,
      type: 'start',
      sampleRate: 8000,
      totalSamples: samples.length,
    });
    reply({ id: job.id, type: 'chunk', start: 0, samples, load: 1 });
    reply({ id: job.id, type: 'end', level });
  };
  send(0.25, 1);
  assert.equal(posted.length, 2);
  // Evict the first take while the second is still in the worker.
  engine.speechCache.clear();
  send(-0.5, 2);
  assert.equal(posted.length, 2);
  assert.ok(job.finished);
  assert.equal(job.reused, 1);
  assert.equal(job.chunks[0].samples, job.chunks[2].samples);
  assert.equal(job.levels[2].level, job.levels[0].level);
  const before = engine.recording();
  engine.stop();
  engine.speechCache.clear();
  const replay = await engine.replay();
  assert.equal(replay.reused, 3);
  assert.deepEqual(engine.recording(), before);
  assert.equal(posted.length, 2);
  engine.dispose();
});

it('replays completed PCM without transcription or synthesis after field eviction', async () => {
  const { engine, posted, render } = setup();
  engine.setTier(audioTierIndex('telephone'));
  const first = await render(input);
  const recording = engine.recording();
  engine.player.cursor = first.plan.duration + 1;
  engine.frame();
  engine.speechCache.clear();
  engine.setTier(audioTierIndex('wideband'));
  engine.player.cursor = 0;
  engine.addFullLexicons = () => {
    throw new Error('Unexpected transcription');
  };
  const replay = await engine.replay();
  assert.equal(replay.reused, 3);
  assert.equal(posted.length, 3);
  assert.equal(replay.timeline, first.timeline);
  assert.equal(engine.frame().field, null);
  assert.equal(engine.status.audioLevel, audioTierIndex('telephone'));
  assert.deepEqual(engine.recording(), recording);
  assert.deepEqual(engine.player.played, first.chunks);
  engine.dispose();
});

it('never replays a partial take or a voice that needs copy consent', async () => {
  const { engine, render } = setup();
  await engine.speak(input);
  engine.stop();
  assert.equal(await engine.replay(), null);
  engine.setTier(audioTierIndex('telephone'));
  await render({ ...input, requiresCopyConsent: true });
  engine.stop();
  assert.equal(await engine.replay(), null);
  engine.dispose();
});

it('does not show a neighbouring phrase’s pressure when its own field was evicted', async () => {
  const { engine, render } = setup();
  engine.setTier(audioTierIndex('telephone'));
  const original = await render(input);
  const middle = original.clips[1].key;
  const take = engine.speechCache.get(middle);
  engine.speechCache.clear();
  engine.speechCache.put(middle, take);
  engine.stop();
  const replay = await engine.replay();
  assert.equal(replay.reused, 3);
  assert.ok(!engine.frame().field);
  engine.player.cursor = replay.clips[1].audioAt;
  assert.ok(engine.frame().field?.pressure.length);
  engine.player.cursor = replay.clips[2].audioAt;
  assert.ok(!engine.frame().field);
  engine.dispose();
});

it('plays the narrator’s own plan and reuses PCM only for unchanged readings', async () => {
  const { engine, posted } = setup();
  const { prepareUtterance } = await import('../src/synthesize.js');
  let readings = 0;
  const render = (text, physics) => {
    readings++;
    return {
      ...prepareUtterance(text, { lang: 'en', physics }),
      samples: new Float32Array([0.1, 0.3]),
      sampleRate: 16000,
    };
  };
  const first = await engine.narrate('Tea.', 'continuous', render);
  assert.equal(engine.frame().plan, first.plan);
  assert.equal(engine.frame().field, null);
  assert.equal(engine.status.text, 'Tea.');
  engine.stop();
  const again = await engine.narrate('Tea.', 'continuous', render);
  assert.equal(again.reused, 1);
  assert.equal(readings, 1);
  engine.stop();
  const other = await engine.narrate('Tea.', 'classic', render);
  assert.equal(other.plan.physics, 'classic');
  assert.equal(readings, 2);
  engine.stop();
  const pending = engine.narrate('New.', 'classic', render);
  engine.stop();
  assert.equal(await pending, null);
  assert.equal(engine.job, null);
  assert.equal(readings, 2);
  assert.equal(posted.length, 0);
  engine.dispose();
});
