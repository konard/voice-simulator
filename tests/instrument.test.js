import { describe, it, expect } from 'test-anywhere';
import { prepareUtterance, synthesize } from '../src/synthesize.js';
import { estimatePitch } from '../src/acoustics/analysis.js';
import {
  instrumentRequest,
  EXERCISES,
  noteName,
} from '../examples/universal-app/src/components/instrument-score.js';

function planned(score, settings = {}) {
  const request = instrumentRequest(score, {
    tempo: 120,
    vibrato: 0,
    ...settings,
  });
  return prepareUtterance(request.text, request).plan;
}

describe('Vocal instrument', () => {
  it('preserves beat length through swing, rests and syllable attacks', () => {
    const plan = planned('A3/ma A3/a - - A3:1', { swing: 30 });
    const vowels = plan.segments.filter((part) => part.kind === 'vowel');
    const lead = vowels[0].start - 0.065;
    expect(Math.abs(vowels[0].end - lead - 0.325) < 1e-6).toBe(true);
    expect(Math.abs(vowels[1].end - lead - 0.5) < 1e-6).toBe(true);
    expect(Math.abs(vowels[2].start - lead - 1) < 1e-6).toBe(true);
    expect(Math.abs(vowels[2].end - lead - 1.5) < 1e-6).toBe(true);
    expect(plan.channels.f0[Math.round(0.25 * plan.frameRate)]).toBe(220);
  });
  it('applies vibrato and transposition to the pitch track', () => {
    const plan = planned('A3:1', { transpose: 2, vibrato: 50 });
    const pitch = plan.channels.f0.slice(
      Math.round(0.25 * plan.frameRate),
      Math.round(0.5 * plan.frameRate)
    );
    expect(Math.max(...pitch) > 251 && Math.min(...pitch) < 243).toBe(true);
    expect(noteName(61)).toBe('C#4');
  });
  it('drives the acoustic renderer at the requested singing pitch', () => {
    const req = instrumentRequest('A3/a:1', { tempo: 120, vibrato: 0 });
    const { samples, sampleRate } = synthesize(req.text, { ...req, tier: 0 });
    const hz = estimatePitch(samples, sampleRate, {
      min: 150,
      max: 320,
      start: 0.2,
      duration: 0.1,
    });
    expect(Math.abs(hz - 220) < 5).toBe(true);
  });
  it('renders nonzero finite samples for every built-in exercise', () => {
    for (const score of Object.values(EXERCISES)) {
      const req = instrumentRequest(score, { tempo: 180, swing: 35 });
      const { samples } = synthesize(req.text, { ...req, tier: 0 });
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples.some((value) => Math.abs(value) > 0.001)).toBe(true);
    }
  });
  it('retains distinct creature phonation and percussion gestures', () => {
    const plan = planned('growl chirp hat snare');
    expect(Math.max(...plan.channels.harsh) > 0.8).toBe(true);
    expect(Math.max(...plan.channels.falsetto) > 0.6).toBe(true);
    expect(Math.max(...plan.channels.frication) > 0).toBe(true);
  });
  it('rejects invalid notes and mismatched scores before rendering', () => {
    for (const invalid of ['A8', 'A3/123', '- -', 'D4:0', 'A3 '.repeat(65)]) {
      expect(() => instrumentRequest(invalid)).toThrow();
    }
    const req = instrumentRequest('A3');
    expect(() => prepareUtterance('a i', req)).toThrow();
    req.instrument[0].hz = Infinity;
    expect(() => prepareUtterance('a', req)).toThrow();
  });
});
