import { describe, it, expect } from 'test-anywhere';
import {
  DEFAULT_HEAD,
  planUtterance,
  sampleState,
  tractShape,
  glottalArea,
} from '../src/index.js';
import {
  audioWindow,
  audioReadings,
  foldCycle,
  scoreRows,
  reviewState,
} from '../examples/universal-app/src/components/monitor-data.js';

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
    const time = audioAt + 0.12;
    const expected = sampleState(second, time - audioAt);
    expect(reviewState(job, time)).toEqual({ ...expected, time });
    expect(
      scoreRows(job.plan, job.clips).every((row) => !row.d.includes('NaN'))
    ).toBe(true);
  });
});
