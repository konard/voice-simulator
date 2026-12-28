# Voice session validation

## Offline recording check for issue 83

Running `node experiments/issue-83-recording-fit.mjs` with the JavaScript engine
compares two English golden recordings with no transcript or speaker supplied.
The first clip contains 1.11 seconds of block-detected voiced speech. It
previously produced no fit. The second clip passed the streaming threshold
before the end of the recording, and its first and last distances were both
2.1410. The whole-recording search gave the following results.

| Recording | First distance | Last distance | Passes | Converged |
| --------- | -------------: | ------------: | -----: | --------- |
| en-01     | 2.1590         | 1.6625        | 5      | Yes       |
| en-02     | 2.1856         | 1.6812        | 5      | Yes       |

These two clips are development checks. The original evaluation, including
the complete set of recording scores, remains in the [public report](state-of-the-art.md).

## Live microphone and speaker changes

The [two-recording run](https://github.com/konard/voice-simulator/actions/runs/52127568152)
on `35c3993a` reproduced both offline improvements, detected the speaker
change at 14 s and used 1.21 CPU seconds for 20 s of telephone input.
The male and female synthetic fits converged. Female rate error still
exceeded 5% at 22.93%. The browser did not settle in 20 s.

The 16 kHz microphone had been recomputing the recognition and inversion
of an entire window between passes. It now reuses live word timings and
accumulates only new audio. Run `node experiments/issue-83-live-copy.mjs 16000`
for the paced worker probe. At the automatic level it reached stable in
4.52 s on a synthetic female voice. The worker test also feeds eight seconds
of audio in a single burst followed by a flush. Both checks require two
successive fits with fresh evidence. They do not measure browser rendering.

## Original synthetic recovery

The recovery test uses 20 seconds from each of four 16 kHz, seed-1 minimal
renderings. It passes the audio and English language code to the session.
The expected text and source voice are held by the test.

| Speaker | Tract error | Pitch error | Rate error | Passes | Converged |
| --- | ---: | ---: | ---: | ---: | --- |
| Male | 1.26% → 1.26% | 0.78% → 0.78% | 12.95% → 12.95% | 19 | No |
| Female | 1.42% → 1.42% | 0.97% → 0.97% | 27.86% → 27.86% | 18 | No |
| Child | 1.26% → 1.26% | 0.48% → 0.48% | 19.91% → 19.91% | 19 | No |
| Custom male | 3.84% → 3.84% | 0.00% → 0.00% | 5.56% → 5.56% | 19 | No |

The error columns show the first and last passes. The
[per-parameter measurements](issue-78-synthetic.json) contain the absolute
errors in each parameter's native unit, the target values for the three
thresholded parameters, pass distances and pass counts. Every speaker
finished in `inverting`. Speech-rate error exceeded
5% for each speaker. The custom male also exceeded the 3% tract-length
threshold. The sessions returned no jackknife uncertainty because they never
converged.

## End-to-end gates

| Gate | Measured result |
| --- | --- |
| Speaker change | No `speaker-change` event and no stable voice after 12 s of the male voice followed by 12 s of the female voice |
| Golden set | 0 of 24 recordings reduced distance by 10%. Ten returned no fitted voice. Distances remained flat for the other 14 |
| Telephone performance | 67.54 process CPU seconds for 20 seconds at the tier's native 8 kHz. It finished eight passes. The limit is 20 CPU seconds |

The telephone test was initially profiled at 16 kHz. On that run,
95.35 of 131.19 sampled seconds were in streaming partial results. Speech-mode
analysis took 98.38 sampled seconds across partial and final results. This
includes reference synthesis and measurement as well as measuring the input.
The profile used the telephone test at revision `635da4e` with
`node --cpu-prof --test --test-concurrency=1 --test-name-pattern='fits one core at the telephone tier' tests/heavy/copy-voice-session.test.js`.

## Reproduction

```sh
node experiments/issue-78/session.mjs
node experiments/issue-78/baseline.mjs
node experiments/issue-78/default-plan.mjs d52d5cd
HEAVY_OUT=/tmp/voice-78-heavy node --test --test-concurrency=1 tests/heavy/copy-voice-session.test.js
HEAVY_OUT=/tmp/voice-78-telephone node --test --test-concurrency=1 --test-name-pattern='fits one core at the telephone tier' tests/heavy/copy-voice-session.test.js
npm run test:heavy -- --suite copy
```

The public API probe uses a 5.275-second synthetic sentence with the same
sample rate, tier and seed. It enters `collecting`, `fitting`, then
`inverting`. It completes four passes at distance 1.03425 and synthesizes
23,399 samples for “Hello.” with the first fitted voice. The run took 36.83 s
elapsed and 38.21 s of process CPU time.

The upstream decoder probe supplies the voice from `fitVoice` directly to
`audioToIpa`. It returns zero non-pause segments with confidence at least
0.5 after one or four fit renders, and one consonant after ten renders.
Refinement requires ten such segments, including three distinct vowels.

With the true source head supplied directly to the decoder, none of the
segments reached confidence 0.5. At 8 kHz with beam width 8, one of 14 vowel
predictions matched the synthesis plan at its midpoint. At 16 kHz, two of 16
matched with beam widths 32 and 128.
The [decoder report](../CODEBOOK.md) documents phone error rates for the
existing recognizer.

## Focused checks

The fast session tests on Node.js, Bun and Deno cover the state machine with
controlled pass outputs, deterministic chunking, fit step control, voice-file
round trips and synthesis. The default-plan comparison checks the serialized
planner output against the base revision for English, Russian, Hindi and
Mandarin. Rust and WASM parity checks cover the statistical reductions.

The scheduler yields between generator steps. The existing batch acoustic
analysis, synthesis and IPA decoding can take longer than the required 10 ms
slice. End-to-end convergence, the heavy thresholds and the slice deadline
are open acceptance criteria.
