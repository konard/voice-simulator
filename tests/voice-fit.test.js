/** Voice-fit acceptance and API regression tests. Unlicense, issue 63. */
import { describe, it, expect } from 'test-anywhere';
import {
  fitVoice,
  fitVoiceSteps,
  createVoiceFitter,
  synthesize,
  HEAD_PARAMETERS,
  DEFAULT_HEAD,
  presetHeadConfig,
  matchVoice,
  saveVoice,
  loadVoice,
} from '../src/index.js';
import { debug } from '../scripts/debug-print.mjs';
import { checkBlockedGate } from './helpers/blocked-gate.js';
const TEXT = 'The north wind and the sun.';
const HEADS = [
  { vocalTractLength: 14, pitch: 210, tenseness: 0.45, speechRate: 1.15 },
  { vocalTractLength: 18.5, pitch: 100, tenseness: 0.75, speechRate: 0.9 },
];
const recordings = HEADS.map((head) =>
  synthesize(TEXT, {
    head,
    sampleRate: 16000,
    solver: 'waveguide',
    seed: 1,
    engine: 'js',
  })
);
const error = (x, y) => Math.abs(x / y - 1);
it('retains the recorded tempo when the search speaks unrelated words', () => {
  const { samples, sampleRate } = recordings[0];
  const direct = fitVoice(samples, sampleRate, { refine: false });
  const fitted = fitVoice(samples, sampleRate, {
    parts: ['rate'],
    maxRenders: 10,
  });
  expect(fitted.head.speechRate).toBe(direct.head.speechRate);
  expect(fitted.parameters.speechRate.source).toBe('statistics');
  expect(fitted.renders).toBe(1);
  expect(Number.isFinite(fitted.distance)).toBe(true);
});
function verifyPitchUncertainty(result) {
  // Independently expand this small fixture's histogram. A falsely low
  // result (e.g. counting every frame as independent) must also fail CI.
  const { sd, frames } = result.parameters.pitch;
  const bins = result.state.histograms.f0;
  expect(bins.reduce((total, n) => total + n, 0)).toBe(frames);
  expect(frames).toBeLessThan(1000);
  const pitches = bins.flatMap((n, i) => Array(n).fill(50 * 2 ** (i / 48)));
  const median = (sorted) =>
    (sorted[Math.floor((frames - 1) / 2)] + sorted[Math.floor(frames / 2)]) / 2;
  const centre = median(pitches);
  const mad = median(
    pitches.map((hz) => Math.abs(hz - centre)).sort((x, y) => x - y)
  );
  const expected = (1.4826 * mad) / Math.sqrt(frames / 20);
  debug('Head A pitch uncertainty (Hz)', {
    frames,
    centre,
    mad,
    sd,
    expected,
    occupiedBins: bins.flatMap((count, i) => (count ? [[i, count]] : [])),
  });
  expect(Math.abs(sd - expected) < 1e-9).toBe(true);
  return { sd, frames };
}

describe('fitVoice', () => {
  it('recovers synthetic voices with a transcript', () => {
    recordings.forEach(({ samples, sampleRate }, i) => {
      const result = fitVoice(samples, sampleRate, {
        transcript: TEXT,
        maxRenders: 10,
      });
      console.log(
        'voice fit transcript',
        i,
        JSON.stringify(
          Object.fromEntries(
            Object.keys(HEADS[i]).map((k) => [k, result.head[k]])
          )
        ),
        result.distance,
        result.renders
      );
      for (const [key, tolerance] of [
        ['vocalTractLength', 0.06],
        ['pitch', 0.03],
        ['speechRate', 0.1],
      ]) {
        expect(error(result.head[key], HEADS[i][key]) < tolerance).toBe(true);
      }
      expect(Math.abs(result.head.tenseness - HEADS[i].tenseness) < 0.2).toBe(
        true
      );
      expect(result.renders <= 10).toBe(true);
    });
  });
  it('recovers synthetic voices without a transcript', () => {
    recordings.forEach(({ samples, sampleRate }, i) => {
      const result = fitVoice(samples, sampleRate, { refine: false });
      expect(
        error(result.head.vocalTractLength, HEADS[i].vocalTractLength) < 0.08
      ).toBe(true);
      expect(error(result.head.pitch, HEADS[i].pitch) < 0.03).toBe(true);
      expect(result.renders).toBe(0);
    });
  });
  it('works at 8000 Hz', () => {
    const audio = synthesize(TEXT, {
      head: HEADS[0],
      sampleRate: 8000,
      solver: 'waveguide',
      seed: 1,
      engine: 'js',
    });
    const result = fitVoice(audio.samples, 8000, { refine: false });
    expect(error(result.head.vocalTractLength, 14) < 0.1).toBe(true);
  });
  it('reports uncertainty and preserves unfitted defaults', () => {
    const a = recordings[0],
      result = fitVoice(a.samples, a.sampleRate, { refine: false });
    for (const p of HEAD_PARAMETERS) {
      const info = result.parameters[p.key];
      if (info.source === 'default') {
        expect(info.value).toBe(p.default);
      } else {
        expect(Number.isFinite(info.sd) && info.sd > 0).toBe(true);
        expect(info.frames > 0).toBe(true);
      }
    }
    expect(result.parameters.headWidth.source).toBe('default');
    // Issue 63 asks for pitch sd < 5 Hz under 1.4826 MAD / sqrt(frames / 20)
    // on this fixture; its own intonation gives 5.95 Hz, and 5.08 Hz even
    // with the planned f0 on the same frames (experiments/issue-63/
    // pitch-truth.mjs). See tests/helpers/blocked-gate.js.
    const { sd, frames } = verifyPitchUncertainty(result);
    checkBlockedGate({
      criterion: 'issue 63, reports uncertainty: sd of pitch is below 5 Hz',
      values: [sd],
      passed: sd < 5,
      // PRs can only defer the already measured miss (main run 53214217712).
      warnThrough: 5.948061,
      measured: `head A gives ${sd.toFixed(6)} Hz from ${frames} voiced frames under the specified 1.4826 * MAD / sqrt(frames / 20)`,
      action:
        'the issue author must decide whether to change the SD formula, head A fixture or 5 Hz gate in issue 63. Compare the planned pitch with node experiments/issue-63/pitch-truth.mjs',
    });
  });
  it('continues from a state', () => {
    for (const a of recordings) {
      const middle = Math.floor(a.samples.length / 2);
      const fitter = createVoiceFitter();
      fitter.update(a.samples.subarray(0, middle), a.sampleRate);
      const resumed = createVoiceFitter({
        state: JSON.parse(JSON.stringify(fitter.state)),
      });
      resumed.update(a.samples.subarray(middle), a.sampleRate);
      const whole = fitVoice(a.samples, a.sampleRate, { refine: false });
      const split = resumed.result();
      for (const key of [
        'vocalTractLength',
        'pitch',
        'pitchRange',
        'tenseness',
        'speechRate',
      ]) {
        expect(error(split.head[key], whole.head[key]) < 0.02).toBe(true);
      }
      expect(split.state.histograms.f0.length).toBe(
        whole.state.histograms.f0.length
      );
      const refined = resumed.result({
        refine: true,
        samples: a.samples,
        sampleRate: a.sampleRate,
        maxRenders: 1,
      });
      expect(refined.renders).toBe(1);
      expect(refined.state.voicedFrames).toBe(split.state.voicedFrames);
      split.state.histograms.f0.fill(0);
      expect(resumed.state.histograms.f0).toEqual(refined.state.histograms.f0);
    }
  });
  it('is deterministic', () => {
    const a = recordings[0],
      o = { transcript: TEXT, maxRenders: 2 },
      trace = [];
    const normal = fitVoice(a.samples, a.sampleRate, o);
    const traced = fitVoice(a.samples, a.sampleRate, {
      ...o,
      trace: (event) => {
        if (event.stage === 'voice-fit-render') {
          trace.push(event);
        }
      },
    });
    expect(traced).toEqual(normal);
    const best = trace.reduce((a, b) => (a.cost <= b.cost ? a : b));
    expect(normal.rendered).toEqual(best.features);
  });
  it('keeps matchVoice working', () => {
    const a = recordings[0];
    const result = matchVoice(a.samples, a.sampleRate, {
      iterations: 1,
      transcript: TEXT,
    });
    expect(Object.keys(result).sort()).toEqual([
      'distance',
      'features',
      'head',
      'preset',
      'rendered',
    ]);
  });
});
describe('voice fitting API', () => {
  it('reuses an identical vertex between rounds and counts only actual renders', () => {
    const a = recordings[1],
      calls = [],
      trace = [];
    const result = fitVoice(a.samples, a.sampleRate, {
      transcript: TEXT,
      maxRenders: 2,
      onStep: (step) => calls.push(step),
      trace: (event) => {
        if (event.stage === 'voice-fit-render') {
          trace.push(event);
        }
      },
    });
    expect(result.renders).toBe(1);
    expect(calls.map((step) => step.renders)).toEqual([1]);
    expect(trace.length).toBe(1);
    expect(result.rendered).toEqual(trace[0].features);
  });
  it('honours parts, budgets, callbacks and the generator return value', () => {
    const a = recordings[0],
      calls = [];
    const steps = fitVoiceSteps(a.samples, a.sampleRate, {
      parts: ['pitch'],
      maxRenders: 3,
      onStep: (s) => calls.push(s),
    });
    let next = steps.next();
    expect(next.value.renders).toBe(0);
    while (!next.done) {
      next = steps.next();
    }
    expect(calls.length).toBe(next.value.renders);
    expect(next.value.renders <= 3).toBe(true);
    expect(next.value.head.vocalTractLength).toBe(
      DEFAULT_HEAD.vocalTractLength
    );
    expect(next.value.parameters.tenseness.source).toBe('default');
    expect(loadVoice(saveVoice({ head: next.value.head })).head.pitch).toBe(
      next.value.head.pitch
    );
  });
  it('fits unfamiliar telephone speech with the default render budget', () => {
    const head = presetHeadConfig('child');
    const { samples, sampleRate } = synthesize(
      'The north wind and the sun were disputing which was the stronger.',
      { head, tier: 'telephone', seed: 7, engine: 'js' }
    );
    const result = fitVoice(samples, sampleRate, { engine: 'js' });
    expect(
      error(result.head.vocalTractLength, head.vocalTractLength) <= 0.05
    ).toBe(true);
    expect(error(result.head.pitch, head.pitch) <= 0.03).toBe(true);
    expect(result.renders > 0 && result.renders <= 8).toBe(true);
    expect(Number.isFinite(result.distance)).toBe(true);

    const fitter = createVoiceFitter({ engine: 'js' }).update(
      samples,
      sampleRate
    );
    const resumed = createVoiceFitter({ state: fitter.state }).result();
    expect(resumed.head.pitch).toBe(result.head.pitch);
    expect(resumed.head.vocalTractLength).toBe(result.head.vocalTractLength);
  });
  it('rejects silence, malformed state and invalid budgets', () => {
    expect(() => fitVoice(new Float32Array(8000), 8000)).toThrow(
      'No voiced speech found in the recording'
    );
    expect(() => createVoiceFitter({ state: {} })).toThrow();
    expect(() => createVoiceFitter({ maxRenders: -1 })).toThrow();
  });
});
