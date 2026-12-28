/** Separate fitting data and targets in the public evaluation. Unlicense. */
import { expect, it } from 'test-anywhere';
import {
  movementErrors,
  splitSpeakers,
} from '../experiments/issue-83-speakers.mjs';

it('fits once per speaker and language and holds back every later clip', () => {
  const a = { id: 'a', lang: 'en', speaker: { id: 'first' } };
  const b = { ...a, id: 'b', speaker: { id: 'second' } };
  const c = { ...a, id: 'c', lang: 'ru' };
  const d = { ...a, id: 'd' };
  const e = { ...a, id: 'e' };
  const f = { ...b, id: 'f' };
  expect(splitSpeakers([a, b, c, d, e, f])).toEqual([
    [a, d, e],
    [b, f],
  ]);
});

it('reports range-normalized motion error only over periodic speech', () => {
  const frames = {
    startTime: 1,
    hop: 0.25,
    count: 4,
    speech: [1, 0, 1, 1],
    periodicity: [1, 1, 0.2, 0.45],
  };
  const track = { channels: { height: [0, 99, 99, 1.75] } };
  const sample = (_, t) => ({ height: t });
  const result = movementErrors(frames, {}, track, { height: 2 }, sample);
  expect(result.count).toBe(2);
  expect(result.rmse.height).toBe(Math.sqrt(0.125));
  frames.speech.fill(0);
  expect(() =>
    movementErrors(frames, {}, track, { height: 2 }, sample)
  ).toThrow();
});
