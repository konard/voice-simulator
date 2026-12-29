# Lowest settings: 8 kHz and one core

The matrix runs on 8000 Hz audio with `UV_THREADPOOL_SIZE=1`. The app row
runs in Chromium and uses its normal synthesis and recognition workers.
The other rows run in Node with no workers and no GPU. Input recordings
are converted with `resample`. The Rust engine runs with one thread and
no SIMD. Limits come from `tests/heavy/lowest-thresholds.json` and only
ever become stricter.

- Measured: 2026-12-28T13:10:37.953Z
- Commit: `0fc39d66f16ff32baac247e68db5ad4053bd41a1`
- Command: `node scripts/run-heavy.mjs --suite lowest`
- CPU: Intel(R) Xeon(R) 6975P-C
- Node: v24.22.3
- Pinning: pinned with `taskset -c 0`
- Heap cap: `--max-old-space-size=192`

| Row | quality | js-1 | rust-1 | memory |
| --- | --- | --- | --- | --- |
| synthesis | certified | certified | certified | certified |
| recognition | certified | certified | certified | certified |
| streaming | certified | certified | certified | certified |
| voice-fit | certified | certified | certified | certified |
| session | certified | certified | certified | certified |
| copy | [failed](https://github.com/konard/voice-simulator/issues/178) | certified | certified | certified |
| modes | certified | certified | certified | certified |
| app | certified | certified | — | — |

## Values and limits

| Row | Column | Metric | Value | Limit | Pass |
| --- | --- | --- | ---: | ---: | --- |
| synthesis | quality | WER increase over 16 kHz | 0.0022 | ≤ 0.05 | yes |
| synthesis | js-1 | real-time factor | 0.0275 | ≤ 0.25 | yes |
| synthesis | rust-1 | real-time factor | 0.0182 | ≤ 0.25 | yes |
| synthesis | memory | peak RSS (MB) | 159.4727 | ≤ 256 | yes |
| recognition | quality | PER increase over 16 kHz | 0.0065 | ≤ 0.05 | yes |
| recognition | quality | WER increase over 16 kHz | -0.0556 | ≤ 0.08 | yes |
| recognition | js-1 | real-time factor | 0.1173 | ≤ 0.25 | yes |
| recognition | rust-1 | real-time factor | 0.1172 | ≤ 0.25 | yes |
| recognition | memory | peak RSS (MB) | 176.7656 | ≤ 256 | yes |
| streaming | quality | stream text differing from batch (WER) | 0 | ≤ 0 | yes |
| streaming | js-1 | first partial with words (s) | 0.255 | ≤ 1 | yes |
| streaming | js-1 | CPU load | 0.1242 | ≤ 0.25 | yes |
| streaming | rust-1 | first partial with words (s) | 0.2526 | ≤ 1 | yes |
| streaming | rust-1 | CPU load | 0.0912 | ≤ 0.25 | yes |
| streaming | memory | peak RSS (MB) | 145.9961 | ≤ 256 | yes |
| voice-fit | quality | vocal tract length error | 0.0275 | ≤ 0.05 | yes |
| voice-fit | quality | pitch error | 0.0214 | ≤ 0.03 | yes |
| voice-fit | js-1 | CPU time / audio time | 0.2275 | ≤ 1 | yes |
| voice-fit | rust-1 | CPU time / audio time | 0.1984 | ≤ 1 | yes |
| voice-fit | memory | peak RSS (MB) | 122.1953 | ≤ 256 | yes |
| session | quality | share of voices reaching stable | 1 | ≥ 1 | yes |
| session | quality | vocal tract length error | 0.0197 | ≤ 0.05 | yes |
| session | quality | pitch error | 0.0117 | ≤ 0.03 | yes |
| session | js-1 | CPU time / audio time | 0.1224 | ≤ 0.5 | yes |
| session | rust-1 | CPU time / audio time | 0.1335 | ≤ 0.5 | yes |
| session | memory | peak RSS (MB) | 130.1094 | ≤ 256 | yes |
| copy | quality | mean f0 RMSE (semitones) | 3.8514 | ≤ 1.5 | no |
| copy | quality | mean timing error (ms) | 189.3 | ≤ 30 | no |
| copy | quality | phonemes of the copy agreeing | 0.4586 | ≥ 0.9 | no |
| copy | js-1 | reported, no limit: CPU time / audio time 5.8687 | — | — | certified |
| copy | rust-1 | reported, no limit: CPU time / audio time 5.3 | — | — | certified |
| copy | memory | peak RSS (MB) | 192.4023 | ≤ 256 | yes |
| modes | quality | share of modes recognised | 0.9 | ≥ 0.8 | yes |
| modes | js-1 | real-time factor | 0.1214 | ≤ 0.25 | yes |
| modes | rust-1 | real-time factor | 0.1157 | ≤ 0.25 | yes |
| modes | memory | peak RSS (MB) | 144.0234 | ≤ 256 | yes |
| app | quality | text recognised back | 1 | ≥ 1 | yes |
| app | js-1 | synthesis worker real-time factor | 0.0673 | < 1 | yes |
| app | js-1 | first sound (s) | 0.196 | ≤ 1 | yes |

## Runs

| Row | Engine | CPU (s) | Audio (s) | Peak RSS (MB) | Heap cap | Other measurements |
| --- | --- | ---: | ---: | ---: | --- | --- |
| synthesis | js | 10.784 | 391.707 | 158.4492 | 192 MB, 2 MB semi-space | wer 0.3603, wer16k 0.3581, werIncrease 0.0022, rtf 0.0275, recognitionRtf 0.1823, utterances 160 |
| synthesis | rust | 7.14 | 391.707 | 159.4727 | 192 MB, 2 MB semi-space | wer 0.3603, rtf 0.0182, recognitionRtf 0.1708, utterances 160 |
| recognition | js | 125.672 | 1071.807 | 176.7656 | 192 MB, 2 MB semi-space | rejected 0, per 0.8758, wer 1.2669, rejected16k 0, per16k 0.8693, wer16k 1.3226, perIncrease 0.0065, werIncrease -0.0556, rtf 0.1173, utterances 127 |
| recognition | rust | 125.643 | 1071.807 | 174.7148 | 192 MB, 2 MB semi-space | rejected 0, per 0.8758, wer 1.2669, rtf 0.1172, utterances 127 |
| streaming | js | 7.454 | 60 | 133.6289 | 192 MB, 2 MB semi-space | textMismatch 0, firstPartial 0.255, load 0.1242, partials 240, streamText The quick brown fox jumps over the lady dog. She says she ce…, batchText The quick brown fox jumps over the lady dog. She says she ce…, batchLastWord 59.9875, wholeInputLastWord 59.9875 |
| streaming | rust | 5.469 | 60 | 145.9961 | 192 MB, 2 MB semi-space | textMismatch 0, firstPartial 0.2526, load 0.0912, partials 240, streamText The quick brown fox jumps over the lady dog. She says she ce…, batchText The quick brown fox jumps over the lady dog. She says she ce…, batchLastWord 59.9875, wholeInputLastWord 59.9875 |
| voice-fit | js | 6.824 | 30 | 118.3906 | 192 MB, 2 MB semi-space | vocalTractLengthError 0.0275, pitchError 0.0214, cpuRatio 0.2275 |
| voice-fit | rust | 5.952 | 30 | 122.1953 | 192 MB, 2 MB semi-space | vocalTractLengthError 0.0275, pitchError 0.0214, cpuRatio 0.1984 |
| session | js | 7.346 | 60 | 125.4141 | 192 MB, 2 MB semi-space | stable 1, vocalTractLengthError 0.0197, pitchError 0.0117, cpuRatio 0.1224 |
| session | rust | 8.009 | 60 | 130.1094 | 192 MB, 2 MB semi-space | stable 1, vocalTractLengthError 0.0197, pitchError 0.0117, cpuRatio 0.1335 |
| copy | js | 656.007 | 111.78 | 190.1133 | 192 MB, 2 MB semi-space | f0RmseSemitones 3.8514, timingErrorMs 189.3, phonemeAgreement 0.4586, maxF0RmseSemitones 7.2111, maxTimingErrorMs 702.2, cpuRatio 5.8687, recordings 24 |
| copy | rust | 592.434 | 111.78 | 192.4023 | 192 MB, 2 MB semi-space | f0RmseSemitones 3.8514, timingErrorMs 189.3, phonemeAgreement 0.4586, maxF0RmseSemitones 7.2111, maxTimingErrorMs 702.2, cpuRatio 5.3, recordings 24 |
| modes | js | 13.278 | 109.405 | 139.5273 | 192 MB, 2 MB semi-space | modeShare 0.9, rtf 0.1214, renderRtf 0.0367, utterances 60 |
| modes | rust | 12.657 | 109.405 | 144.0234 | 192 MB, 2 MB semi-space | modeShare 0.9, rtf 0.1157, renderRtf 0.0211, utterances 60 |
| app | js | — | 11.289 | — | none | textBack 1, workerRtf 0.0673, workerRtfMeasured 0.0112, firstSound 0.196, firstChunk 0.196, coldFirstSound 0.497, startDelay 0.195, sampleRate 8000, chunks 89, heard The quick brown fox jumps over the lazy dog. She sells sea s… |
