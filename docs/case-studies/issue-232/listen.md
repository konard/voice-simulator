# Listen to a new sentence and compare presets

Every link in the tables opens a mono WAV. Start with the human recording, then compare the five readings at a comfortable level. All ten synthesized clips use text and fixed profiles at render time. No target recording supplies timing, pitch tracks or spectral corrections.

## New text for the fitted voice

> A further development of the Roman letter took place at Venice.

[Human reference, LJ001-0043, 3.896 s](../../../dev/log/issues/232/pulls/235/listen/LJ001-0043.wav). This sentence was outside both the [PR 231 study](../issue-230/README.md) and [our calibration](calibration.md). The narrator is familiar. The [fixed voice](../../../examples/issue-232/calibration/LJ037-0171.json) was inferred from LJ037-0171 before obtaining this sentence. The first two rows pass the same expanded head parameters, seed and text through different versions of the renderer. The third supplies the fitted voice's original California Boy starting point with all learned overrides removed.

| Download                                                                                       | Seconds | LSD (dB) |   MCD | Pitch RMSE (cents) | Relative L2 |
| ---------------------------------------------------------------------------------------------- | ------: | -------: | ----: | -----------------: | ----------: |
| [PR 231 renderer, fitted](../../../dev/log/issues/232/pulls/235/listen/venice-before.wav)      |   2.974 |   10.809 | 60.83 |                625 |       1.728 |
| [Revised renderer, fitted](../../../dev/log/issues/232/pulls/235/listen/venice-after.wav)      |   2.974 |   10.809 | 61.74 |                589 |       1.713 |
| [Revised renderer, stock](../../../dev/log/issues/232/pulls/235/listen/venice-stock.wav)       |   4.616 |   11.086 | 63.47 |                537 |       1.999 |
| [Narration, classic](../../../dev/log/issues/232/pulls/235/listen/venice-narrated-classic.wav) |   4.430 |    8.463 | 42.42 |                533 |       1.335 |
| [Narration, continuous](../../../dev/log/issues/232/pulls/235/listen/venice-narrated.wav)      |   4.430 |    8.534 | 43.08 |                756 |       1.335 |

The [motion](motion.md) and [physics](physics.md) revisions together reduced pitch error on this sentence but increased mel-cepstral distance. The comparison cannot attribute a change to either revision alone. The fitted reading ends 0.92 s earlier than the recording. The stock voice has lower pitch error than either fitted reading.

To hear the fixed reader in the studio, paste the sentence in **Speak**, choose the model under **Motion and pulse** and open **English narration**. Use **Read with the narrator**. Repeating the same reading reuses the completed take. Chromium exported the same WAV bytes as the continuous example above.

The last two readings continue [PR 231](../issue-230/README.md) with the [reader profile](../../../examples/issue-230/reader.json), pooled [phone envelopes](../../../examples/issue-230/envelopes.json) and both physics settings. They render at 24 kHz and resample to 16 kHz. The classic model has lower pitch error and spectral distances for this reader. This reversal shows why one sentence and one model are inadequate for ranking the solvers. Compared with the first three rows, narration changes the voice, phrasing, rate and filtering together, so the improvement cannot be credited to the physical model alone.

## Same words in five voices

> The yellow fish swam across the lake.

[Human reference, Common Voice 22.0, 3.648 s](../../../dev/log/issues/232/pulls/235/listen/reference.wav). PR 231 used this sentence. The new calibration did not. These are midpoint presets with deliberately different registers. Distances to this single reader do not rank naturalness or validate perceived age.

| Download                                                                               | Seconds | LSD (dB) |   MCD | Pitch RMSE (cents) | Relative L2 |
| -------------------------------------------------------------------------------------- | ------: | -------: | ----: | -----------------: | ----------: |
| [California Male](../../../dev/log/issues/232/pulls/235/listen/californiaMale.wav)     |   2.841 |    14.69 | 82.50 |                452 |       1.436 |
| [California Female](../../../dev/log/issues/232/pulls/235/listen/californiaFemale.wav) |   2.895 |    14.17 | 83.78 |               1472 |       1.708 |
| [California Boy](../../../dev/log/issues/232/pulls/235/listen/californiaBoy.wav)       |   3.070 |    14.85 | 93.63 |               1438 |       1.718 |
| [California Girl](../../../dev/log/issues/232/pulls/235/listen/californiaGirl.wav)     |   2.951 |    14.94 | 83.85 |               1643 |       1.681 |
| [Anime Spark](../../../dev/log/issues/232/pulls/235/listen/animeSpark.wav)             |   2.446 |    14.23 | 82.81 |               1748 |       1.796 |

## What would 95% or 99% mean?

[Aligned measurements](../../../src/metrics/compare.js) use dynamic time warping to compare log spectra (LSD), mel cepstra (MCD) and pitch on jointly voiced frames. Lower is better. The [strict waveform check](../../../experiments/issue-230-levels.mjs) divides the L2 norm of the sample differences by the reference norm at 16 kHz. It aligns at time zero, pads with zeros and applies no gain or timing correction. This ratio can exceed one. If 95% and 99% mean errors no larger than 0.05 and 0.01 respectively, **none passes either threshold**. Perceived similarity needs a separate blinded listener study.

## Reproduce offline

Run `node examples/issue-232/listen.mjs` from the repository root to regenerate the revised WAVs and [measurements with SHA-256 hashes](../../../dev/log/issues/232/pulls/235/listen/metrics.json). The [script](../../../examples/issue-232/listen.mjs) uses the archived before WAV by default. To regenerate it too, run the following with the base commit available locally.

```sh
base=$(mktemp -d)
git archive 5e353a83d38284d269853caf3f15225419ae681b src package.json | tar -x -C "$base"
node examples/issue-232/listen.mjs "$base"
```

Both versions use JS, wideband waveguide, LF source, English, seed 1 and 16 kHz PCM. Comparisons read back the distributed WAVs. The two input hashes and distinctness within each set are checked.

- [LJ Speech](https://keithito.com/LJ-Speech-Dataset/) by Keith Ito and Linda Johnson is public domain in the US. The original 22,050 Hz WAV and text come from [Bookbot](https://huggingface.co/datasets/bookbot/ljspeech_phonemes/tree/5379ba66d6b869d8ba74c8341f3100d645246d5d), train row 42, indexed from zero. The [registry](../../../datasets/registry.json) pins the transcript prefix through that row as `ljspeech-bookbot-venice`. Only that row's speech was added.
- The [Common Voice CC0 source](../../../dev/log/issues/230/pulls/231/data/common_voice_en_18399610.mp3) is pinned as `common-voice-22-yellow`. The reference was decoded with [libsndfile](../../../experiments/issue-230-decode.py) and [resampled](../../../src/audio/resample.js) from 48 to 16 kHz.
