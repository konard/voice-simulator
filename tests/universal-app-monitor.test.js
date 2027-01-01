import { describe, it, expect } from 'test-anywhere';
import {
  DEFAULT_HEAD,
  planUtterance,
  sampleState,
  tractShape,
  glottalArea,
  noiseBreathiness,
  steadyFlow,
  restArea,
} from '../src/index.js';
import {
  audioWindow,
  audioTime,
  audioReadings,
  foldCycle,
  foldDisplay,
  scoreRows,
  reviewState,
} from '../examples/universal-app/src/components/monitor-data.js';

import {
  analyzeFrame,
  updateHistory,
  HISTORY,
  vowelPoint,
  pitchLine,
  FLOOR_DB,
} from '../examples/universal-app/src/components/monitor-analysis.js';

describe('playback monitor', () => {
  it('reads the trailing window across chunks without including future samples', () => {
    const job = {
      sampleRate: 100,
      chunks: [
        { start: 0, samples: Float32Array.of(0, 1, 2) },
        { start: 3, samples: Float32Array.of(3, 4, 5) },
      ],
    };
    expect([...audioWindow(job, 0.05)]).toEqual([1, 2, 3, 4]);
    expect([...audioWindow(job, 0.03)]).toEqual([0, 1, 2]);
    expect(audioWindow(job, 0.07)).toBe(null);
    job.chunks[1].start = 4;
    expect(audioWindow(job, 0.06)).toBe(null);
    expect(audioWindow(null, 1)).toBe(null);
  });
  it('measures RMS and peak from PCM and hides formants during silence or unvoiced intervals', () => {
    const samples = new Float32Array(640);
    const job = { sampleRate: 16000, chunks: [{ start: 0, samples }] };
    expect(audioReadings(job, 0.04, true).formants).toEqual([]);
    samples.fill(-0.5);
    const { peak, rms, formants } = audioReadings(job, 0.04, false);
    expect(rms).toBe(0.5);
    expect(peak).toBe(0.5);
    expect(formants).toEqual([]);
  });
  it('uses the articulatory plan for finite traces and conserves mean LF area', () => {
    const plan = planUtterance('ama', { head: DEFAULT_HEAD });
    const rows = scoreRows(plan);
    expect(rows.length).toBe(9);
    expect(
      rows.every((row) => row.d.startsWith('M') && !/NaN|Infinity/.test(row.d))
    ).toBe(true);
    const head = plan.head;
    const shape = tractShape(sampleState(plan, 0.12), head);
    const { area, flow } = foldCycle(shape, head);
    expect(area[0]).toBe(area.at(-1));
    expect(flow.every((value) => Number.isFinite(value) && value >= 0)).toBe(
      true
    );
    const mean =
      area.slice(1).reduce((sum, x) => sum + x, 0) / (area.length - 1);
    const expected =
      100 *
      glottalArea(shape.glottis, head.breathiness, head.glottalChink, head);
    expect(Math.abs(mean - expected) < 1e-9).toBe(true);
    expect(Math.max(...area) > mean).toBe(true);
  });

  it('uses the active clip’s LF physics for both playback and replay', () => {
    const plan = planUtterance('ama', {
      head: DEFAULT_HEAD,
      physics: 'continuous',
    });
    const shape = tractShape(sampleState(plan, 0.12), plan.head);
    const classic = { ...plan, physics: 'classic' };
    const clips = [
      { plan: classic, at: 0 },
      { plan, at: plan.duration },
    ];
    const job = { options: { source: 'lf' }, plan: classic, clips };
    const early = foldDisplay(job, 0.12, shape, plan.head);
    const late = foldDisplay(
      { ...job, replay: true },
      plan.duration + 0.12,
      shape,
      plan.head
    );
    expect(early.balanced).toBe(false);
    expect(late.balanced).toBe(true);
    expect([...early.area]).toEqual([
      ...foldCycle(shape, plan.head, false).area,
    ]);
    expect([...late.area]).toEqual([...foldCycle(shape, plan.head, true).area]);
    expect(early.area.some((a, i) => Math.abs(a - late.area[i]) > 0.01)).toBe(
      true
    );
  });

  it('reports two-mass targets without inventing a sampled aperture or flow', () => {
    const glottis = { adduction: 1, foldTension: 1.4 };
    for (const job of [
      { options: { source: 'folds' }, replay: true },
      { source: 'folds', sound: false },
    ]) {
      const display = foldDisplay(job, 0, { glottis }, DEFAULT_HEAD);
      expect(display).toEqual({
        source: 'folds',
        adduction: 1,
        tension: 1.4,
        restMm2: 100 * restArea(1),
      });
    }
  });

  it('uses the breathing control and active constriction in the LF estimate', () => {
    const plan = planUtterance('a', { head: DEFAULT_HEAD });
    const head = plan.head;
    const shape = tractShape(sampleState(plan, 0.1), head);
    shape.glottis.breath = 0.6;
    shape.frication.area = 0.018;
    const { area, flow } = foldCycle(shape, head, true);
    const mean =
      area.slice(1).reduce((sum, x) => sum + x, 0) / (area.length - 1);
    const expected =
      100 *
      glottalArea(
        shape.glottis,
        noiseBreathiness(head.breathiness, 0.6),
        head.glottalChink,
        head
      );
    expect(Math.abs(mean - expected) < 1e-9).toBe(true);
    const i = area.indexOf(Math.max(...area));
    const expectedFlow = steadyFlow(
      10 * shape.glottis.lungPressure,
      area[i] / 100,
      shape.frication.area + shape.velumArea
    );
    expect(Math.abs(flow[i] - expectedFlow.flow) < 1e-9).toBe(true);
  });

  it('reviews cached sentences at their actual PCM offsets', () => {
    const first = planUtterance('ama', { head: DEFAULT_HEAD });
    const second = planUtterance('isi', { head: DEFAULT_HEAD });
    const audioAt = first.duration + 0.01;
    const job = {
      plan: { duration: audioAt + second.duration },
      clips: [
        { plan: first, at: 0 },
        { plan: second, at: first.duration, audioAt },
      ],
    };
    const time = first.duration + 0.12;
    const expected = sampleState(second, time - first.duration);
    expect(reviewState(job, time)).toEqual(expected);
    expect(Math.abs(audioTime(job, time) - audioAt - 0.12) < 1e-10).toBe(true);
    expect(
      scoreRows(job.plan, job.clips).every((row) => !row.d.includes('NaN'))
    ).toBe(true);
  });
});

describe('audio plots', () => {
  const rate = 16000;
  const tone = Float32Array.from(
    { length: rate * 3 },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * 250 * i) / rate)
  );
  const all = { frequency: true, period: true, vowels: true };
  it('locates a known tone and preserves the one-sided amplitude in dBFS', () => {
    const { bands, pitch } = analyzeFrame(tone.subarray(0, 640), rate, all);
    const peak = Math.max(...bands);
    expect(Math.abs(peak + 6.0206) < 0.01).toBe(true);
    expect(bands.indexOf(peak)).toBe(8);
    expect(Math.abs(pitch - 250) < 1).toBe(true);
  });
  it('leaves gaps on silence, unvoiced pitch and absent or out-of-range formants', () => {
    const quiet = analyzeFrame(new Float32Array(640), rate, all);
    expect(Math.max(...quiet.bands)).toBe(FLOOR_DB);
    expect(quiet.pitch).toBe(0);
    expect(vowelPoint(quiet.formants)).toBe(null);
    expect(vowelPoint([500, 4500])).toBe(null);
    expect(vowelPoint([750, 1000])).toEqual({ x: 240, y: 70 });
    const d = pitchLine([{ pitch: 100 }, quiet, { pitch: 200 }, null]);
    expect(d.match(/M/g).length).toBe(2);
  });
  it('backfills a bounded history, reuses overlap and drops future frames on rewind', () => {
    const job = { sampleRate: rate, chunks: [{ start: 0, samples: tone }] };
    const cache = new Map();
    const onlySpectrum = { frequency: true };
    let result = updateHistory(cache, job, 2, onlySpectrum);
    expect(result.pending).toBe(true);
    expect(cache.size).toBe(3);
    for (let i = 0; i < HISTORY && result.pending; i++) {
      result = updateHistory(cache, job, 2, onlySpectrum);
    }
    expect(result.pending).toBe(false);
    expect(cache.size).toBe(HISTORY);
    const previous = result.frames.at(-1);
    expect(previous.pitch).toBe(0);
    result = updateHistory(cache, job, 2.04, onlySpectrum);
    expect(cache.size).toBe(HISTORY);
    expect(result.frames.at(-2)).toBe(previous);
    result = updateHistory(cache, job, 0.04, onlySpectrum);
    expect(cache.size).toBe(1);
    expect(result.frames.filter(Boolean).length).toBe(1);
  });
});
