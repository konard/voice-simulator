/** Numerical parity of copy controls in JavaScript and native Rust. Unlicense. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pitchBeforePhonation } from '../src/acoustics/glottis.js';
import { itUnless } from './helpers/skip.js';
import {
  loudnessGain,
  matchLevels,
  pitchContour,
  preservePauses,
  rmsTrack,
  sourceGain,
  sustainGaps,
} from '../src/session/copy-prosody.js';
import {
  blendControl,
  offsetControl,
  offsetPenalty,
} from '../src/session/copy-refinement.js';
import {
  phoneDuration,
  sampleTrack,
  sourceFrame,
  warpPlan,
} from '../src/session/warp.js';

const native = process.env.COPY_NATIVE_PROBE;

itUnless(
  !native && 'set COPY_NATIVE_PROBE to the copy_controls example executable'
)('matches native copy controls', () => {
  const f0 = Float32Array.from({ length: 72 }, (_, i) => {
    if (i < 5 || (i >= 60 && i <= 62)) {
      return 0;
    }
    if (i >= 23 && i <= 27) {
      return 240 + i * 0.5;
    }
    return i === 49 ? 800 : 120 + i * 0.25;
  });
  const audio = Float32Array.from(
    { length: 640 },
    (_, i) => ((i % 31) - 15) / 128
  );
  const { values, threshold } = rmsTrack(audio, 16000, 11, 200);
  // Rust prints shortest decimal representations of f32; round back before comparing.
  const [
    nativePitch,
    nativeLevels,
    nativeControls,
    nativeWarp,
    nativeGain,
    nativePauses,
    nativePressure,
    nativeSource,
  ] = execFileSync(native, { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line.replaceAll('-inf', 'null')));
  assert.deepEqual(Float32Array.from(nativePitch), pitchContour(f0, 200, 130));
  const near = (actual, expected) =>
    assert.ok(
      Math.abs(actual - expected) < 1e-10,
      `${actual} differs from ${expected}`
    );
  values.forEach((value, i) => {
    if (Number.isFinite(value)) {
      near(nativeLevels[i], value);
    } else {
      assert.equal(nativeLevels[i], null);
    }
  });
  const span = { start: 0.1, end: 0.2, sourceStart: 0.2, sourceEnd: 0.3 };
  const expected = [
    threshold,
    loudnessGain(-22, -42),
    loudnessGain(-42, -22),
    loudnessGain(-28, -32),
    phoneDuration(0.1, 0.025, 0.003, true),
    phoneDuration(0.1, 0.05, 0.003, true),
    phoneDuration(0.1, 0.025, 0.6, true),
    phoneDuration(0.1, 0.025, 0.6, false),
    sourceFrame(0.161, span, 200),
    sampleTrack(new Float32Array([1, 2, 3]), 1.25),
    Math.fround(blendControl(0.375, 0.614, 0.5)),
    Math.fround(offsetControl(0.375, -0.05, 4, 10)),
    offsetPenalty(0.1, 0.05),
    pitchBeforePhonation(240, 0, 1),
    pitchBeforePhonation(25, 1, 0),
    pitchBeforePhonation(60, 0.7, 0.2),
  ];
  expected.forEach((value, i) => near(nativeControls[i], value));

  const loudness = new Float32Array([0.3, 0.5, 0.7, 0.8, 0.9]);
  const plan = {
    frameRate: 200,
    duration: 0.02,
    channels: { loudness },
    segments: [
      {
        kind: 'vowel',
        token: { kind: 'vowel', symbol: 'a', base: 'a' },
        start: 0,
        end: 0.02,
        duration: 0.02,
      },
    ],
  };
  const warped = warpPlan(plan, [{ ipa: 'a', start: 0.005, end: 0.035 }], {
    duration: 0.04,
  });
  assert.deepEqual(Float32Array.from(nativeWarp), warped.channels.loudness);

  matchLevels(
    loudness,
    { values: [-25, -45, -35, -20, -18], threshold: -40 },
    { values: [-28, -60, -60, -25, -12], threshold: -50 }
  );
  assert.deepEqual(Float32Array.from(nativeGain), loudness);

  const gains = new Float32Array(42).fill(0.75);
  const valuesDb = new Float64Array(42).fill(-70);
  for (const i of [9, 13, 26]) {
    valuesDb[i] = -10;
  }
  preservePauses(gains, { values: valuesDb, threshold: -50 }, 200);
  assert.deepEqual(Float32Array.from(nativePauses), gains);
  checkHeldPressure(nativePressure);
  assert.deepEqual(nativeSource, [
    sourceGain(210, false, 0.5),
    sourceGain(0, false, 0.5),
    sourceGain(0, true, 0.875),
    sourceGain(0, true, 1),
  ]);
});

function checkHeldPressure(nativePressure) {
  const gain = new Float32Array(50).fill(0.9);
  gain[23] = 0.5;
  const hold = { lungPressure: 735, loudness: 1, voicing: 0.9 };
  const channels = {
    lungPressure: new Float32Array(50),
    voicing: new Float32Array(50),
    loudness: new Float32Array(50),
  };
  sustainGaps(
    { frameRate: 200, segments: [{ start: 0.02, end: 0.22, hold }], channels },
    gain
  );
  assert.equal(channels.lungPressure[22], 0);
  assert.equal(channels.lungPressure[24], 735);
  assert.deepEqual(Float32Array.from(nativePressure), channels.lungPressure);
}
