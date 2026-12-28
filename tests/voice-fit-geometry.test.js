/** Refit a personalised head without discarding unfitted proportions. Unlicense. */
import { describe, expect, it } from 'test-anywhere';
import { fitVoice, synthesize, DEFAULT_HEAD } from '../src/index.js';

describe('personalised voice fitting', () => {
  const transcript = 'Hello there.';
  const { samples, sampleRate } = synthesize(transcript, {
    tier: 'wideband',
    seed: 1,
    head: { pitch: 185 },
  });

  it('keeps supplied proportions through statistics and candidate renders', () => {
    const initialHead = Object.freeze({
      headWidth: 1.14,
      oralWidth: 1.12,
      pitch: 80,
    });
    const candidates = [];
    const fit = fitVoice(samples, sampleRate, {
      initialHead,
      transcript,
      maxRenders: 3,
      onStep: ({ head }) => candidates.push(head),
    });
    expect(candidates.length > 0).toBe(true);
    for (const head of [...candidates, fit.head]) {
      expect(head.headWidth).toBe(initialHead.headWidth);
      expect(head.oralWidth).toBe(initialHead.oralWidth);
      expect(head.pitch > initialHead.pitch).toBe(true);
    }
    expect(fit.parameters.headWidth.source).toBe('initial');
    expect(fit.parameters.noseLength.source).toBe('default');
    expect(fit.head.noseLength).toBe(DEFAULT_HEAD.noseLength);
  });

  it('only searches selected parts and validates an explicit rendering tier', () => {
    const fit = fitVoice(samples, sampleRate, {
      initialHead: { vocalTractLength: 16, pitch: 150 },
      parts: ['pitch'],
      renderTier: 'telephone',
      maxRenders: 2,
    });
    expect(fit.head.vocalTractLength).toBe(16);
    expect(fit.renders).toBe(1);
    expect(Number.isFinite(fit.distance)).toBe(true);
    expect(() =>
      fitVoice(samples, sampleRate, { renderTier: 'unavailable' })
    ).toThrow();
  });
});
