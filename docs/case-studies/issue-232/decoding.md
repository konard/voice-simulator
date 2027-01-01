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
Both paths use the same 256-row codebook, supplied voice and language.
No reference phone enters the search.

| Speech                                              | Rate   |    LPC | Rendered |
| --------------------------------------------------- | ------ | -----: | -------: |
| First two tuning sentences per language, two voices | 16 kHz | 83.39% |   76.58% |
| Same synthetic material                             | 8 kHz  | 85.43% |   77.50% |
| Four held-out LibriVox recordings                   | 16 kHz | 89.60% |   80.16% |
| Same recordings                                     | 8 kHz  | 86.56% |   85.45% |

For each language take the first clip whose reader has other recordings.
Fit the voice on those other clips only. The references are unreviewed.
At 16 kHz three readers improved, with the largest change on zh-01.
On en-03 the error increased from 81.40% to 83.72%. Four speakers cannot
establish a general advantage.

The original rescoring test uses the first held-out synthetic sentence per
language and ten readings. With the rendered model enabled, rescoring
increased phone error from 71.99% to 72.75% at 16 kHz and from 69.09% to
71.17% at 8 kHz. To repeat, add `renderedSeeds: true` to the `audioToIpa`
options in `sentenceCases` in `tests/recognition-rescoring.test.js` and run
`node --test --test-name-pattern='does not hurt synthetic' tests/recognition-rescoring.test.js`.
These regressions are why the decoder keeps its original default.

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

The paired measurements above use a subset of tuning sentences and four separate recordings. The original gates still require the full held-out sets. The connectivity tests establish no new aggregate error rate, streaming delay or CPU budget result.
