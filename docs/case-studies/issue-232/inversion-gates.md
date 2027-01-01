# Articulation recovery and render-back error

[Issue 65](https://github.com/konard/voice-simulator/issues/65) specifies four
synthetic accuracy checks. [PR 149](https://github.com/konard/voice-simulator/pull/149)
identified a mismatch between LPC observations of the combined source and
tract and analytical transfer functions in the codebook. Its
[waveguide experiment](../../../experiments/issue-65-waveguide-candidates.mjs)
matched rendered rows at four pitches. [Issue 150](https://github.com/konard/voice-simulator/issues/150)
and [PR 151](https://github.com/konard/voice-simulator/pull/151) separately
track the error on public-domain human voices.

## Change

Direct batch and fixed-lag inversion now default to `renderedSeeds: true`.
The host renders only the phonetic seed rows at the supplied head's nominal
pitch. For the default head this took 234 rows of a 5,000-row book. Each
60 ms steady waveguide render provides five overlapping windows at 25–45 ms.
For each candidate, take the minimum squared log-mel difference across those
windows after subtracting the mean difference to remove gain. Use bands up
to approximately 4 kHz to compare the same lower resonances across rates.
This is an observation cost. The evaluation metric remains unchanged.

A very quiet stop can remain marked as speech when its decay has high
autocorrelation. Look for a drop over 25 dB in 20 ms and over 12 dB in the
last hop, a centroid below 70 Hz and fewer than 300 crossings per second
before the drop. Require a centroid under 550 Hz for both preceding frames.
At the analysis floor (−99 dB or below) disregard the current centroid and
the crossing count. The lattice admits nearby lip closures for up to 25 ms
while energy continues to fall.

[The first test on classic speech](https://github.com/konard/voice-simulator/actions/runs/53199696806/job/164744659230)
missed the seal in “apa”. Its preceding frame had 281 crossings per second,
above the previous cutoff of 250. The revised limit allows two crossings
per cycle up to 150 Hz. The second frame helps exclude velar transients.
Run `node experiments/issue-232-stop-cues.mjs` for 144 combinations of
speaker, rate, vowel, stop, seed and source model. This remains a heuristic.
Other vowel contexts and attenuated sounds can give false detections.

Both engine paths consume the same host-prepared candidate lattice.
Viterbi search, smoothing and source estimation are unchanged. No phone,
timestamp or control from the original plan enters the estimator. The
rendered search excludes interpolated and random rows and bypasses the
analytical formant score. It assumes the usual front-end pre-emphasis.
Use `renderedSeeds: false` for the original full-table LPC/formant search.
The [IPA decoder](decoding.md#comparing-acoustic-models) defaults to LPC and
allows both choices. Budgeted copy refinement retains LPC. Whispers
retain their existing specialized search. The cache holds up to two analysis
configurations per codebook array and includes the full voice in its key.

## Recovery checks

Run `node --test --test-concurrency=1 tests/recognition-inversion{,-seeds}.test.js`
in Bash. In strict mode 16 of 17 checks passed, including the gain invariance
and fallback check at 11,025 Hz. Steady vowels, sentence channels and lip
closure now fail CI on regression even on pull requests. All twelve stop
tests used the default head at 16 kHz across classic and continuous motion
with seeds 1 and 8.

Run `node experiments/issue-232-inversion.mjs --sentence` to compare both
searches on identical audio from the default classic source. See the
[measurements](../../../dev/log/issues/232/pulls/235/data/inversion.txt).

| Check                                | LPC search     | Rendered seeds   | Required         |
| ------------------------------------ | -------------- | ---------------- | ---------------- |
| Steady vowels, male and female       | —              | 31/31, 30/31     | ≥85% each        |
| Sentence height/backness RMS, 16 kHz | .305/.300      | .106/.080        | ≤.12/.15         |
| Sentence height/backness RMS, 8 kHz  | .343/.338      | .116/.138        | ≤.15/.20         |
| Lip amount in apa, ata, aka          | —              | ≥.9997/.000/.000 | >.5 only for apa |
| Sentence MCD, 16 and 8 kHz           | 39.98/42.35 dB | 28.59/27.57 dB   | ≤5/6 dB          |

Stream agreement measured 99.28%. Warm inversion ran at 0.0103 and 0.0124
times audio duration at 16 and 8 kHz. The sentence render-back check still
fails. Recovered broad tongue positions alone leave substantial differences
in constriction, nasal coupling, timing and excitation.

## Which controls account for the remaining error?

Run `node experiments/issue-232-channel-errors.mjs` for the
[two-rate diagnostics](../../../dev/log/issues/232/pulls/235/data/channel-errors.jsonl).
After inference, substitute groups of controls from the original plan
and render the same sentence again. These substitutions require the
answer key and only diagnose sensitivity. They are excluded from the
accuracy checks.

| Original controls supplied after inference | MCD at 16 kHz | MCD at 8 kHz |
| ------------------------------------------ | ------------: | -----------: |
| None                                       |         28.59 |        27.57 |
| Pitch alone                                |         28.64 |        27.74 |
| All nine source controls                   |         25.92 |        27.33 |
| All twelve tract controls                  |         12.39 |        13.85 |
| All 34 controls except pitch               |          6.88 |         7.69 |
| All 21 controls estimated by the inverter  |          1.62 |         1.75 |
| All 35 controls                            |          0.00 |         0.00 |

Restoring tract motion reduced error much more than restoring excitation.
The effects interact. Pitch alone barely changed the score, yet retaining
only the estimated pitch still missed both targets. The speech-frame RMS
pitch errors were 2.295 and 2.249 Hz respectively. These results describe
one sentence and one estimator. They set no lower bound on achievable error.

## Human recording

`node experiments/issue-232-inversion.mjs` compares the first public-domain
LibriVox fixture, en-01, against both paths with the same default head,
pitch and formants. MCD fell from 60.663 to 57.603 dB. Inversion alone took
38 ms for the original path, 479 ms with initial seed rendering and 34 ms
with reuse. These are local timings for one 3.115 s recording.

The [historical report](../../reports/recognition-inversion.md) measured
60.749 dB with fitted heads across 24 recordings. The new single-item check
uses no fit. The full fitted benchmark has not been rerun. The 9 dB target
remains open. The next step is to evaluate continuous tract interpolation
and source refinement together with `node --test tests/heavy/recognition-inversion.test.js`
under the original metric and speaker grouping.
