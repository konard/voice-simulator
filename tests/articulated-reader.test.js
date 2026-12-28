import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'test-anywhere';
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
