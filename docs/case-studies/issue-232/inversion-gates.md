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

The default follows [PR 247](https://github.com/konard/voice-simulator/pull/247).
At 8 and 16 kHz it uses [simulator calibration](../../CODEBOOK.md#acoustic-to-articulatory-inversion)
for large codebooks. Offline reconstruction at the analysis rate can also
apply a spectral correction measured from the original recording every 10 ms.
Omit the correction with `articulationPlan(track, { equalize: false })` to
measure the controls on their own.

Choose `renderedSeeds: true` to compare a second observation model in batch
or fixed-lag inversion.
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
analytical formant score. References use the recording's analysis
pre-emphasis and fall back to 0.97 for older frames that omit it.
Use `renderedSeeds: false` for the original full-table LPC/formant search.
The [IPA decoder](decoding.md#comparing-acoustic-models) also allows both
choices alongside calibrated alignment. Whispers
retain their existing specialized search. The cache holds up to two analysis
configurations per codebook array and includes the full voice in its key.

## Recovery checks

Run `node --test --test-concurrency=1 tests/recognition-inversion{,-seeds}.test.js`
in Bash. All 19 checks passed with strict assertions, including the gain
invariance and LPC comparison at 11,025 Hz. In addition to the calibrated
closure test, twelve stop cases exercise rendered seeds at 16 kHz across
classic and continuous motion with seeds 1 and 8.

Run `node experiments/issue-232-inversion.mjs --sentence` to compare the
three searches on identical audio from the default classic source. The
[paired results](../../../dev/log/issues/232/pulls/235/data/inversion-calibrated.txt)
include both controls alone (`mcd`) and corrected audio (`equalized`).

| Calibrated search                  |    16 kHz |     8 kHz |
| ---------------------------------- | --------: | --------: |
| Height / backness RMS              | .078/.061 | .099/.072 |
| Controls alone, MCD (dB)           |     30.08 |     32.66 |
| With spectral correction, MCD (dB) |      1.97 |      2.18 |
| Maximum allowed MCD (dB)           |         5 |         6 |

The corrected output passes. The inferred controls alone miss both limits.
The default model recovered 30/31 and 27/31 steady vowels for the male
and female heads, respectively. Lip closure measured 0.937 in “apa” and
zero in “ata” and “aka”. Stream agreement was 99.99%.

The [earlier comparison](../../../dev/log/issues/232/pulls/235/data/inversion.txt)
at `e445122d` used controls alone. The two explicit options reproduce its
sentence errors.

| Check                                | LPC search     | Rendered seeds   | Required         |
| ------------------------------------ | -------------- | ---------------- | ---------------- |
| Steady vowels, male and female       | —              | 31/31, 30/31     | ≥85% each        |
| Sentence height/backness RMS, 16 kHz | .305/.300      | .106/.080        | ≤.12/.15         |
| Sentence height/backness RMS, 8 kHz  | .343/.338      | .116/.138        | ≤.15/.20         |
| Lip amount in apa, ata, aka          | —              | ≥.9997/.000/.000 | >.5 only for apa |
| Sentence MCD, 16 and 8 kHz           | 39.98/42.35 dB | 28.59/27.57 dB   | ≤5/6 dB          |

With rendered seeds, stream agreement measured 99.28%. Warm inversion ran at 0.0103 and 0.0124
times audio duration at 16 and 8 kHz. Recovered broad tongue positions alone leave substantial differences
in constriction, nasal coupling, timing and excitation.

## Which controls account for the remaining error?

Run `node experiments/issue-232-channel-errors.mjs` for the
[two-rate diagnostics](../../../dev/log/issues/232/pulls/235/data/channel-errors.jsonl).
After inversion with rendered seeds and correction disabled, substitute
groups of controls from the original plan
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

## Human recordings

`node experiments/issue-232-inversion.mjs` compares the first public-domain
LibriVox fixture, en-01, against all three paths with the same default head,
pitch and formants. Controls alone gave 60.663 dB with LPC, 57.603 dB with
rendered seeds and 55.889 dB with calibration. Applying the correction to
the calibrated result gave 2.781 dB.

Run this strict test from the repository root to fit each speaker and
measure reconstruction of 24 recordings.

```sh
node --test --test-concurrency=1 tests/heavy/recognition-inversion.test.js
```

The [corrected renders](../../../dev/log/issues/232/pulls/235/data/golden-calibrated.json)
at `f2648733` averaged 3.677 dB. Every recording met the 9 dB target. The
renderer uses its own source and phase, but matching 40 bands per window
depends on the target audio. This cannot measure the realism of a newly
generated sentence or prove recovery of physical geometry.

These results and the [earlier controls-only measurements](../../../dev/log/issues/232/pulls/235/data/golden-inversion.json)
at `ec69ec5a` use one head fitted on **all** available recordings for each
of ten LibriVox readers. This tests reconstruction of the fitting material.
[Transfer to unseen text](calibration.md) is a separate experiment. Match
each row by utterance ID to the [historical report](../../reports/recognition-inversion.md).
Each language has six recordings. The averages weight recordings equally.

| Language | Earlier MCD (dB) | Rendered seeds (dB) | Improved | Below constant spectrum |
| -------- | ---------------: | ------------------: | -------: | ----------------------: |
| English  |           63.193 |              60.220 |        5 |                       4 |
| Russian  |           60.487 |              60.275 |        4 |                       4 |
| Hindi    |           53.444 |              53.368 |        3 |                       5 |
| Mandarin |           65.871 |              65.502 |        3 |                       4 |
| All      |           60.749 |              59.841 |       15 |                      17 |

Mean error fell for eight readers and rose for two. The largest decrease
was 9.805 dB on en-06 and the largest increase was 8.331 dB on en-02.
The constant spectrum uses each recording's own mean cepstrum and scored
61.041 dB on average. None of the 24 earlier renderings met 9 dB. The original
[metric scale](../issue-150/README.md) is unchanged. This comparison
spans revisions and cannot isolate the effect of the search alone.
