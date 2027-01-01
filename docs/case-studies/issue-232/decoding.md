# Timed IPA decoding

[Issue #66](https://github.com/konard/voice-simulator/issues/66) and the [accuracy follow-up #153](https://github.com/konard/voice-simulator/issues/153) are closed. Neither has discussion comments. Both describe targets that the checked-in reports still miss. The experimental segmental decoder runs in `audioToIpa` and the phones mode of recognition. The default word decoder uses a separate search.

## Why a complete recording could lose every phone

A search path must reach the last boundary. The [previous fix](../issue-153/README.md) subdivided uninterrupted spans longer than 400 ms. It left two ways to disconnect an otherwise valid recording.

- With candidates at 0, 15 and 405 ms, both consecutive gaps fit under the maximum. The 15 ms landmark survives candidate merging but is too early to end a phone. Skipping it takes 405 ms. The decoder now accounts for a neighboring interval below the 20 ms minimum on either side when deciding whether to add an intermediate candidate. In this case the extra candidate is at 210 ms.
- A 10 ms speech flag between two mandatory pauses admits no phone arc. The decoder now treats the two pauses as continuous when the isolated flag cannot fit even one phone. A 20 ms interval still has its own phone.

The JavaScript and Rust implementations retain the original duration limits, weights, beam and metric definitions. These decisions use the observed time grid and speech flags. They require no transcript, expected phone count or known head.

## Evidence

Both new JavaScript test cases returned zero complete paths before the repair. The five focused checks below passed after it. The new cases exercise both compact single-best search and lattice search, including controls at exactly 20 and 400 ms.

```sh
node --test --test-concurrency=1 \
  --test-name-pattern='keeps single-best|decodes steady speech|keeps a path|keeps speech around|returns nothing for silence' \
  tests/recognition-decode.test.js tests/recognition-decode-connectivity.test.js
```

The Rust unit tests in `crates/voice-simulator-core/src/decode.rs` cover both cases. This focused run did not compile Rust or rerun the corpus benchmarks.

## Comparing acoustic models

For timed IPA, choose `renderedSeeds: true` to match the log spectra of
[rendered phonetic seeds](inversion-gates.md). The default retains the
faster startup of LPC lookup. Batch, parallel and streaming analysis share
this choice. Whispered frames keep their specialized table. The [regression
test](../../../tests/recognition-decode-seeds.test.js) checks the middle
vowel of a three-vowel utterance in all three paths.

Run `node experiments/issue-232-decoding.mjs` and repeat with `--synthetic`.
The [measurements](../../../dev/log/issues/232/pulls/235/data/decode.jsonl)
give phone error rate per utterance, averaged equally within each row.
All variants use the same 256-row codebook, supplied voice and language.
No reference phone enters the search. “Rendered” changes the acoustic
observations. “Tuned” also changes the weights used to select a reading.

| Speech                                              | Rate   |    LPC | Rendered |  Tuned |
| --------------------------------------------------- | ------ | -----: | -------: | -----: |
| First two tuning sentences per language, two voices | 16 kHz | 83.39% |   76.58% | 75.23% |
| Same synthetic material                             | 8 kHz  | 85.43% |   77.50% | 77.24% |
| Four held-out LibriVox recordings                   | 16 kHz | 89.60% |   80.16% | 80.33% |
| Same recordings                                     | 8 kHz  | 86.56% |   85.45% | 83.77% |

For each language take the first clip whose reader has other recordings.
Fit the voice on those other clips only. The references are unreviewed.
At 16 kHz three readers improved over LPC, with the largest change on zh-01.
On en-03 the error increased from 81.40% to 83.72% and then to 86.05%.
Tuning helped the four-reader average at 8 kHz and hurt it slightly at
16 kHz. Four speakers cannot establish a general advantage.

The original rescoring test uses the first held-out synthetic sentence per
language and ten readings. With the rendered model enabled, rescoring
increased phone error from 71.99% to 72.75% at 16 kHz and from 69.09% to
71.17% at 8 kHz. To repeat, add `renderedSeeds: true` to the `audioToIpa`
options in `sentenceCases` in `tests/recognition-rescoring.test.js` and run
`node --test --test-name-pattern='does not hurt synthetic' tests/recognition-rescoring.test.js`.
These regressions are why the decoder keeps its original default.

## Candidate timing and search weights

Run `node scripts/tune-decoder.mjs --rendered` to test 27 combinations
on 40 synthetic tuning sentences at 16 kHz with seed 1. The best mean
phone error was 71.99%. Its duration, broad class and phonotactic
weights were 0.25, 2 and 0.5, compared with 1, 4 and 2 for LPC.
Select `renderedSeeds: 'tuned'` to use these weights with the rendered
spectra. The original command without a flag still tunes the LPC model.

Run `node experiments/issue-232-boundaries.mjs` to compare the three
variants on the separate [held-out material](../../../tests/helpers/decoder-material.js).
Each language has four sentences and two voices, giving 32 recordings at
16 kHz. The decoder knows the language and voice. The experiment uses the
plan only to score the results. The [observations](../../../dev/log/issues/232/pulls/235/data/boundaries.jsonl)
include the first reading's phone error rate (`per`) and the lowest rate
among up to ten readings (`best`), both expressed as fractions.

| Mean phone error            |    LPC | Rendered |  Tuned |
| --------------------------- | -----: | -------: | -----: |
| English                     | 76.29% |   75.85% | 65.93% |
| Russian                     | 79.60% |   80.30% | 72.92% |
| Hindi                       | 85.96% |   80.33% | 90.94% |
| Mandarin                    | 77.32% |   63.29% | 61.78% |
| All, first reading          | 79.79% |   74.94% | 72.89% |
| All, best available reading | 74.95% |   70.06% | 67.94% |

Tuning helped three languages and hurt Hindi. Even choosing by reference
after decoding saved only 4.84, 4.88 and 4.95 percentage points
respectively. The target is at least five.

| Timing measure                                            |     LPC | Rendered |   Tuned |
| --------------------------------------------------------- | ------: | -------: | ------: |
| Possible phone boundaries within 20 ms                    | 724/838 |  745/838 | 745/838 |
| Selected phone boundaries within 20 ms (`found`)          | 322/838 |  323/838 | 346/838 |
| Possible syllable starts within 50 ms                     | 251/252 |  252/252 | 252/252 |
| Selected syllable starts within 50 ms in order (`onTime`) |  57/252 |   70/252 |  93/252 |
| Sum of absolute syllable count errors (`countError`)      |      71 |       65 |      51 |

“Possible” gives an optimistic upper bound. Keep every segment that can
belong to a complete path from the beginning to the end of the recording.
Ignore its phone label, search cost and beam pruning. For each distinct
planned phone boundary, check for any nearby edge. For syllables, assign
the earliest unused phone start in each successive 100 ms window centered
on a planned start. The windows have equal widths, so choosing an earlier
eligible time leaves at least as many options for later starts. The file
records unmatched totals as `outside` and `missed`. These candidates need
not all belong to the same path.

For “हम हर दिन दूध पीते हैं।” with the male voice, the planned syllable
start at 722.5 ms lies between LPC candidates at 650 and 830 ms. Neither
is within 50 ms. Changing the search costs alone cannot meet the 100%
target on this grid. Both rendered searches have a candidate for every
start. With tuning the decoder selects only 93 in time. Improving the
score and syllable grouping remains essential.

## Remaining acceptance criteria

The following are **historical** results from the [synthetic measurements](../../CODEBOOK.md#audio-to-ipa) and [golden report](../../../reports/heavy/recognition-decode.md).

| Evaluation                                         |  Error | Target |
| -------------------------------------------------- | -----: | -----: |
| Synthetic, language supplied, 16 kHz               | 79.79% |   ≤25% |
| Synthetic, language supplied, 8 kHz                | 82.44% |   ≤35% |
| Synthetic, universal, 16 kHz                       | 92.12% |   ≤40% |
| Golden, language supplied, both rates, phone       | 86.38% |   ≤60% |
| Golden, language supplied, both rates, broad class | 50.07% |   ≤35% |

A complete path is necessary for a reading. Its accuracy depends on which phones the scorer favors. The [earlier diagnostic](../issue-153/README.md) found that even choosing the best possible path among the three highest-scoring labels on each span still yielded 69.88% phone and 38.69% broad-class error. That experiment restricted the candidate labels for diagnosis. The production decoder scores the full inventory before beam pruning. The golden report also records zero speaker-reviewed references out of 24.

The timing comparison covers the full synthetic set at 16 kHz with known language. The four human clips cover only part of the golden set. Neither experiment establishes streaming delay or CPU cost.
