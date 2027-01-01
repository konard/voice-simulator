# Can an inferred voice match another passage?

Eleven readers yielded [eleven editable voice files](../../../examples/issue-232/calibration). The fitted voice beat its closest stock California voice on **18 of 24 other recordings** under the simulator's combined acoustic distance. Only **three of six** readers with additional passages improved on average. A reader with more clips has more influence on the first result. Giving each reader equal weight raised the mean error from 4.209 to 4.411. Keep these fits as examples pending independent listening tests.

## Reproduce

To reproduce these numbers, run `node experiments/issue-232-calibration.mjs` at the repository root at revision `ae265b3f`. The later [motion update](motion.md) can change the estimates. The [listening comparison](listen.md) keeps these fitted settings fixed across renderer versions. The [experiment](../../../experiments/issue-232-calibration.mjs) overwrites the example voices and [per-clip CSV](../../../dev/log/issues/232/pulls/235/calibration/transfer.csv) offline. It checks strict voice file loading, finite measurements and coverage. For example, pass the contents of [LJ037-0171.json](../../../examples/issue-232/calibration/LJ037-0171.json) to `loadVoice` and use its returned `head` with `synthesize`. Files contain parameter overrides relative to this revision's presets. They contain no recording, phoneme schedule or corrective gain track.

- The [LibriVox clips](../../../tests/fixtures/golden/README.md) extend the comparison to ten readers across English, Russian, Hindi and Mandarin. [LibriVox](https://librivox.org/pages/public-domain/) states that recordings are public domain in the US and advises checking elsewhere. The experiment never reads the unconfirmed transcript or IPA into the model.
- The [PR 231 collection](../../../dev/log/issues/230/pulls/231/README.md) supplies eleven clips by one reader. [LJ Speech](https://keithito.com/LJ-Speech-Dataset/) documents the public-domain source and single-speaker design. Only LJ037-0171 enters this fit. All ten other clips are held out here, including passages used for calibration in earlier work. These recordings are familiar to the project.
- Each reader's first manifest clip selects the nearest of four rendered preset midpoints. `fitVoice` estimates parameters without a transcript. Keep everything without a statistical estimate at its preset value. Compare zero, half and full movement toward the estimated parameters on that first clip. Freeze the best candidate and its baseline for all subsequent clips. File names identify the training clip.
- Every candidate speaks the same English [probe](../../../src/analysis/voice-fit-calibration.js) with the JS waveguide at 16 kHz and seed 1. The [objective](../../../src/analysis/voice-fit-objective.js) is a weighted root mean square of scaled differences including pitch, formants, source, rate and spectral measures. It downweights text-dependent terms. Comparing different words and languages still confounds speaker, phonetics, performance and recording channel.

## Results

Each cell gives mean error before → after fitting, rounded from the CSV. Pitch is the absolute log ratio between median fundamental frequencies in cents. Spacing is the absolute difference in estimated formant spacing. Lower is better throughout.

| Split             | Clips |      Distance | Pitch (cents) | Spacing (Hz) |
| ----------------- | ----: | ------------: | ------------: | -----------: |
| Training          |    11 | 3.851 → 2.849 | 273.9 → 171.6 |  44.5 → 67.3 |
| Held out, all     |    24 | 3.381 → 3.132 | 225.5 → 307.8 |  52.9 → 59.8 |
| Held out, LJ only |    10 | 2.609 → 2.002 | 205.0 → 140.0 |  21.0 → 36.0 |

The combined score can improve while pitch or spacing gets worse. For example, the tracker returned 378 Hz on en-03 and 196 Hz on en-04 for the same reader. The fitted probe reached 362 Hz. The near octave discrepancy merits checking pitch tracks against manually marked periods before using this fit. It could reflect performance, tracking error or both.

All four California presets were selected at least once. Labels identify acoustic starting points only. For example, LJ037-0171 selected californiaBoy. These data cannot establish a reader's age, sex, head shape or identity, or validate child-specific anatomy. A stronger follow-up would use repeated utterances from each consenting reader, check tracking errors, aggregate multiple training passages, and evaluate on new readers with both listening judgments and paired geometry where available.
