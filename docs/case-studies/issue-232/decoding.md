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

The next experiment should measure how improving the [inverted channels](inversion.md) affects the correct phone's rank on separate synthetic tuning material. Then rerun the unmodified synthetic gates and the golden benchmark, with references reserved for evaluation. The connectivity tests establish no new aggregate error rate, streaming delay or CPU budget result.
