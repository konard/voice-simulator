import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'test-anywhere';
import { decodeWav } from '../src/audio/wav.js';
import { dynamics } from '../experiments/issue-230-levels.mjs';
import {
  narrativePlan,
  narrativePitch,
} from '../examples/issue-230/phrasing.mjs';
import { prepareUtterance } from '../src/synthesize.js';
import { groupPhones } from '../src/session/warp.js';
import { loadVoice } from '../src/voice-file.js';
import {
  profiles,
  readArticulated,
} from '../examples/issue-230/articulation.mjs';
import { readInStudio } from '../examples/issue-230/resonances.mjs';

const envelopes = JSON.parse(readFileSync('examples/issue-230/envelopes.json'));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
describe('articulated text reader', () => {
  it('uses the planned closure and frication boundaries and covers missing profiles', () => {
    const { plan } = prepareUtterance('Jane chose thin yellow shoes.', {
      lang: 'en',
      head,
      engine: 'js',
      tier: 'wideband',
    });
    const groups = groupPhones(plan.segments);
    const split = groups.filter((g) => g.token.affricate);
    assert.deepEqual(
      split.map((g) => profiles(g).map((p) => p.profile)),
      [
        ['d', 'ʃ'],
        ['t', 'ʃ'],
      ]
    );
    for (const group of split) {
      const [stop, hiss] = profiles(group);
      assert.equal(stop.closure, true);
      assert.equal(hiss.closure, false);
      assert.equal(stop.end, group.parts[1].start);
      assert.equal(hiss.start, stop.end);
      assert.equal(hiss.end, group.end);
    }
    for (const [base, profile] of [
      ['j', 'i'],
      ['θ', 'f'],
    ]) {
      const [phone] = profiles(groups.find((g) => g.token.base === base));
      assert.equal(phone.profile, profile);
      assert.ok(envelopes.table[profile]);
    }
  });
  it('keeps the control timeline and produces bounded repeatable audio from new text', () => {
    const text = 'Choose tea.';
    const control = readInStudio(text, head, envelopes);
    const audio = readArticulated(text, head, envelopes);
    assert.deepEqual(audio.timeline, control.timeline);
    assert.equal(audio.samples.length, control.samples.length);
    assert.ok(audio.samples.every((x) => Math.abs(x) <= 1));
    assert.ok(audio.samples.some((x) => Math.abs(x) > 0.01));
    assert.notDeepEqual(audio.samples, control.samples);
    assert.deepEqual(
      audio.samples,
      readArticulated(text, head, envelopes).samples
    );
  });
});

describe('text-only narration', () => {
  const printing =
    'Printing, then, for our purpose, may be considered as the art of making books by means of movable types.';
  const prepare = (text) =>
    prepareUtterance(text, {
      lang: 'en',
      head,
      engine: 'js',
      tier: 'wideband',
    });
  function pauses({ tokens }, words) {
    return tokens.flatMap((token, i) =>
      token.boundary === 'comma' ? [words[tokens[i + 1]?.word]?.text] : []
    );
  }
  it('keeps a short aside together and splits a long clause without changing the control', () => {
    const prepared = prepare(printing);
    assert.deepEqual(pauses(narrativePlan(prepared), prepared.words), [
      'may',
      'by',
    ]);
    assert.deepEqual(pauses(prepared.plan, prepared.words), [
      'then',
      'for',
      'may',
    ]);
    const long = prepare(
      'The invention of movable metal letters in the middle of the fifteenth century may justly be considered as the invention of the art of printing.'
    );
    assert.deepEqual(pauses(narrativePlan(long), long.words), ['may']);
    const list = prepare('Tea, coffee, or cake?');
    assert.deepEqual(pauses(narrativePlan(list), list.words), ['coffee', 'or']);
    assert.equal(narrativePlan({ ...list, words: [] }), list.plan);
  });
  it('retains the requested physical model when rephrasing English', () => {
    const prepared = prepareUtterance('Tea, coffee, or cake?', {
      lang: 'en',
      head,
      physics: 'continuous',
    });
    const plan = narrativePlan(prepared);
    assert.notEqual(plan, prepared.plan);
    assert.equal(plan.physics, 'continuous');
  });
  it('keeps pressure and amplitude consistent across sentence boundaries', () => {
    const plan = narrativePlan(prepare('We read. We sang.'));
    const { lungPressure, loudness, f0 } = plan.channels;
    const pressure = lungPressure.slice();
    const amplitude = loudness.slice();
    narrativePitch(plan);
    // Smoothed articulators can approach zero without reaching it.
    assert.ok(lungPressure.some((v, i) => v > pressure[i]));
    assert.ok(
      lungPressure.every(
        (v, i) =>
          Math.abs(v - pressure[i] * (loudness[i] / amplitude[i]) ** (2 / 3)) <
          0.001
      )
    );
    assert.ok(f0.every((v) => Number.isFinite(v) && v > 0));
  });
  it('brings pitch movement closer to a reading with independent timing', () => {
    const data = 'dev/log/issues/230/pulls/231/data';
    const speed = (suffix) =>
      dynamics(decodeWav(readFileSync(`${data}/LJ001-0009${suffix}.wav`)))
        .speed;
    const target = speed('');
    const control = speed('-articulated');
    const narrated = readArticulated(printing, head, envelopes, {
      narration: true,
    });
    assert.ok(narrated.samples.every((x) => Math.abs(x) <= 1));
    assert.ok(
      Math.abs(dynamics(narrated).speed - target) <
        Math.abs(control - target) / 2
    );
  });
});
