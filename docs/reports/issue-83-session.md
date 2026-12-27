# Four synthetic speakers in a voice session

Commit [8a281bb8](https://github.com/konard/voice-simulator/commit/8a281bb8). Each test uses the first 20 seconds of the same English passage, seed 1, minimal tier, JavaScript and 16 kHz. The custom speaker uses the male preset with a 17.8 cm tract, 100 Hz pitch and 0.85 speaking rate.

## Recovery criteria

Of 12 estimates, 12 met the percentage limit and 9 were within three jackknife standard errors of the true value. Both comparisons use unrounded measurements. The final column checks the second criterion independently of the first.

| Speaker | Parameter | Passes | Converged | Error | Limit | Absolute error | Three standard errors | Covered |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| male | vocalTractLength | 5 | true | 0.04304% | 3% | 0.007403 | 0.0426 | yes |
| female | vocalTractLength | 4 | true | 0.8929% | 3% | 0.1321 | 0.219 | yes |
| child | vocalTractLength | 7 | true | 1.418% | 3% | 0.1957 | 0.1865 | no |
| custom male | vocalTractLength | 4 | true | 2.504% | 3% | 0.4457 | 0.5978 | yes |
| male | pitch | 5 | true | 0.8075% | 2% | 0.9529 | 12.95 | yes |
| female | pitch | 4 | true | 1.239% | 2% | 2.675 | 10.36 | yes |
| child | pitch | 7 | true | 0.3187% | 2% | 0.7618 | 23.56 | yes |
| custom male | pitch | 4 | true | 0.009054% | 2% | 0.009054 | 3.162 | yes |
| male | speechRate | 5 | true | 2.641% | 5% | 0.02641 | 0.02317 | no |
| female | speechRate | 4 | true | 1.139% | 5% | 0.01162 | 0.08795 | yes |
| child | speechRate | 7 | true | 1.365% | 5% | 0.01256 | 0.02837 | yes |
| custom male | speechRate | 4 | true | 3.865% | 5% | 0.03285 | 0.02371 | no |

## Absolute errors at the first and last voice events

The table shows first → last in the [parameter units](../../src/head-config.js). The other 119 of 143 parameters had zero error at both events for all speakers. A shared default can give zero error without the estimator recovering that parameter from sound.

| Group | Parameter | Unit | Male | Female | Child | Custom male |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| anatomy | vocalTractLength | cm | 0.216 → 0.007403 | 0.2102 → 0.1321 | 0.1742 → 0.1957 | 0.6843 → 0.4457 |
| anatomy | pharynxRatio | 1 | 0.04 → 0.04 | 0.01 → 0.01 | 0.02 → 0.02 | 0.04 → 0.04 |
| anatomy | pharynxWidth | x | 0.09 → 0.09 | 0.2 → 0.2 | 0.25 → 0.25 | 0.09 → 0.09 |
| anatomy | oralWidth | x | 0.04 → 0.04 | 0.18 → 0.18 | 0.23 → 0.23 | 0.04 → 0.04 |
| anatomy | mouthWidth | x | 0.05 → 0.05 | 0.02 → 0.02 | 0 | 0.05 → 0.05 |
| anatomy | lipThickness | x | 0 | 0.06 → 0.06 | 0.05 → 0.05 | 0 |
| anatomy | jawRange | x | 0.03 → 0.03 | 0.08 → 0.08 | 0.1 → 0.1 | 0.03 → 0.03 |
| anatomy | tongueSize | x | 0.04 → 0.04 | 0.02 → 0.02 | 0.06 → 0.06 | 0.04 → 0.04 |
| anatomy | nasalSize | x | 0.13 → 0.13 | 0.1 → 0.1 | 0.27 → 0.27 | 0.13 → 0.13 |
| anatomy | headWidth | x | 0.06 → 0.06 | 0.04 → 0.04 | 0.11 → 0.11 | 0.06 → 0.06 |
| anatomy | headHeight | x | 0.06 → 0.06 | 0.04 → 0.04 | 0.11 → 0.11 | 0.06 → 0.06 |
| anatomy | noseLength | x | 0.08 → 0.08 | 0.08 → 0.08 | 0.2 → 0.2 | 0.08 → 0.08 |
| folds | pitch | Hz | 0.9207 → 0.9529 | 2.102 → 2.675 | 1.159 → 0.7618 | 0 → 0.009054 |
| folds | tenseness | 1 | 0.015 → 0.007699 | 0.13 → 0.1294 | 0.1 → 0.09675 | 0.0425 → 0.03714 |
| folds | breathiness | 1 | 0.006766 → 0.001096 | 0.2131 → 0.2124 | 0.1938 → 0.1935 | 0.00371 → 0.01237 |
| folds | jitter | % | 0.4809 → 0.4809 | 0.6808 → 0.6808 | 0.5486 → 0.5486 | 0.4406 → 0.4406 |
| folds | shimmer | % | 2.869 → 2.869 | 3.376 → 3.376 | 2.545 → 2.545 | 2.4 → 2.4 |
| folds | glottalChink | mm² | 0 | 1 → 1 | 1 → 1 | 0 |
| folds | foldLength | cm | 0.1 → 0.1 | 0.4 → 0.4 | 0.7 → 0.7 | 0.1 → 0.1 |
| folds | breathExponent | 1 | 0.004 → 0.004 | 0.004 → 0.004 | 0.004 → 0.004 | 0.004 → 0.004 |
| breathing | aspirationLevel | x | 0 | 0.3 → 0.3 | 0.2 → 0.2 | 0 |
| articulation | speechRate | x | 0.1295 → 0.02641 | 0.2841 → 0.01162 | 0.1832 → 0.01256 | 0.04727 → 0.03285 |
| expression | pitchRange | st | 0.2712 → 0.3068 | 0.5564 → 0.5854 | 0.4316 → 0.4442 | 0.1663 → 0.2417 |
| expression | vibrato | 1 | 0 | 0 | 0.05 → 0.05 | 0 |

## Reproduce

The test saves its measurements before it checks the thresholds. Run the second command even when an assertion fails.

```sh
HEAVY_OUT=reports/session node --test --test-name-pattern='recovers known parameters' tests/heavy/copy-voice-session.test.js
node experiments/issue-83-session-report.mjs reports/session/copy-voice-session.json 8a281bb8
```
