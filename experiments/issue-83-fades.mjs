/** Inspect the largest changes during a broadband fricative transition. Unlicense. */
import { createEngine, planUtterance } from '../src/index.js';
import {
  largestStep,
  rms,
  streamPlan,
  tierIndex,
} from '../tests/helpers/adaptive-stream.js';
const engine = await createEngine({
  engine: process.argv[2] ?? 'js',
  threads: 1,
});
const plan = planUtterance('sː', { durations: [0.38] });
const at = (s) => Math.round(s * 48000);
const to = tierIndex('ultra');
const { samples: target } = await streamPlan(engine, plan, to);
for (const tier of ['telephone', 'narrowband']) {
  const from = tierIndex(tier);
  const { samples: source } = await streamPlan(engine, plan, from);
  const { samples, stream } = await streamPlan(engine, plan, from, {
    requests: [{ time: 0.18, level: to }],
  });
  const [change] = stream.switches;
  const start = at(change.at + stream.preroll),
    end = start + at(stream.overlap);
  const step = (lane) => largestStep(lane, start - 1, end + 1);
  const peak = step(samples);
  const ratio = peak / Math.max(step(source), step(target));
  let pos = 0;
  for (let i = start; i <= end; i++) {
    if (Math.abs(samples[i] - samples[i - 1]) === peak) {
      pos = i - start;
    }
  }
  console.log(tier, change, 'ratio', ratio, 'at frame', pos, 'of', end - start);
  for (const lane of [source, target, samples]) {
    console.log(step(lane), rms(lane, start, end));
  }
}
engine.close();
