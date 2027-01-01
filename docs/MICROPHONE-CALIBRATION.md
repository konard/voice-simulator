# Comparing microphone arrival times

Use the microphone calibration recorder with permission from everyone present.
For a calibration take, keep the microphones stationary, put the clap source
about the same distance from each, leave a short silence, clap once, then leave
another short silence before stopping. Avoid speech, music, clipping and
repeated claps during this take. Repeat the experiment to check consistency.

After stopping a take with at least two channels, select **Compare clap times**.
The comparison appears below the WAV files. Download **Timing and settings
(JSON)** to include the estimates and any rejection reasons under
`clapOffsets`. Without the comparison the export contains only the original
timing information and settings.

The recorder keeps one WAV per browser channel on a shared Web Audio clock.
The helper accepts the completed take passed to the recorder's `onFinish`
callback. It reads one PCM array at a time and leaves the files, gaps and
metadata unchanged.

```js
import { measureClapOffsets } from './examples/universal-app/src/engine/calibration-offsets.js';

const { reference, channels } = measureClapOffsets(take);
```

The first usable filename becomes the reference. A delay of +200 frames at
16 kHz means the clap arrived 12.5 ms later in that channel. Negative delays
mean earlier arrival. The absolute normalized correlation measures waveform
similarity, allowing different gains or reversed polarity. It is not a
probability. Arrival differences include acoustic travel, reflections, input
processing and buffering. A single clap cannot determine hardware latency,
clock drift, or synchronization to a separate scan. No samples are shifted.

Channels without a measurement carry a reason instead of a numerical delay.

| Reason         | Interpretation                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `reference`    | The channel used for comparisons. If none qualifies, `reference` is null.                                                             |
| `missing`      | Missing or short PCM, or an attack too near a recording boundary.                                                                     |
| `weak`         | The strongest sample change is below 0.01 on normalized PCM, below eight times the RMS change, or the signal contains nonfinite data. |
| `gap`          | Missing recorded frames touch the 12 ms analysis window.                                                                              |
| `ambiguous`    | A competing attack, competing correlation peak or search boundary makes the estimate uncertain.                                       |
| `mismatch`     | No local match reaches an absolute correlation of 0.65.                                                                               |
| `out-of-range` | The candidate delay exceeds 250 ms in either direction.                                                                               |

These conservative thresholds are heuristics. The estimator locates the
largest first difference on each channel, then refines the difference between
those frame positions within ±2 ms by correlating the attacks. Another loud
transient could look like a clap. If a measurement fails, try another isolated
clap in a quieter environment and check the exported input events.
