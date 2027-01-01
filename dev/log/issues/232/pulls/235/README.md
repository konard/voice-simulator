# California voices, motion and recording

This folder holds the evidence for [issue 232](https://github.com/konard/voice-simulator/issues/232)
and [PR 235](https://github.com/konard/voice-simulator/pull/235). The
[case study](../../../../../../docs/case-studies/issue-232/README.md) maps each request
to its implementation, tests and outstanding measurements.

## Inputs

- [Issue snapshot](data/issue.json) with its [reference screenshot](https://github.com/user-attachments/assets/546599e0-090c-4cd2-be67-66549626d504).
  The downloaded image had SHA-256 `0f63330cf541fa37f847e507b88a330665e23478f5c6303dffd4acfcadc4d7f5`. GitHub reported no formal sub-issues or issue comments during the investigation.
- [Project history](history/issues.tsv) and [checks after PR 231](history/checks-231.tsv).
  The Pages deployment 8918699690 used `5e353a83` on December 29, 2026. This explains why the released site could still show the earlier interface. The npm workflow failed separately.
- The [CHIMERA interface](https://chimera.audio/) and [source repository](https://github.com/jamesondh/chimera-vocal-synth) informed the choice of displays and modes. The controls in the issue image specify a presentation and a voice family. They supply no audio target, tissue coefficients or calibration data.
- [LiNo palettes](https://github.com/konard/konard.github.io/blob/main/src/ui/palettes.lino) and [site presets](https://github.com/konard/konard.github.io/blob/main/src/settings/presets.js) informed the Mission, Matrix and Amber choices. The studio uses [Link Foundation UI](https://github.com/link-foundation/ui) for navigation. The [motion study](../../../../../../docs/case-studies/issue-232/motion.md) compares analytic gestures with published models and VocalTractLab.

## Listening and regression data

- [WAVs, transcripts, hashes and scores](listen/metrics.json) and [listening guide with provenance](../../../../../../docs/case-studies/issue-232/listen.md).
- [Controls alone](data/golden-inversion.json), [corrected reconstruction on 24 recordings](data/golden-calibrated.json) and [control substitutions on synthetic speech](data/channel-errors.jsonl). The [strict verification](../../../../../../docs/case-studies/issue-232/inversion-gates.md#human-recordings) passed with the recording's spectral envelope. [Paired measurements](data/inversion-calibrated.txt) isolate the effect of the correction on a synthetic sentence and one recording.
- [Calibration distances](data/alignment.jsonl) and [recognition comparisons](data/decode.jsonl) with the four [search options](../../../../../../docs/case-studies/issue-232/decoding.md#comparing-acoustic-models).
- [Calibration and transfer by reader](calibration/transfer.csv), [pitch uncertainty](history/pitch-truth.jsonl) and [local inverse-filter results](history/inverse-filter.txt).
- Reproduce the deployed view with [the Pages preview seed](https://konard.github.io/voice-simulator/?seed=preview) on the base commit. For the local view follow the [app instructions](../../../../../../examples/universal-app/README.md) and open `?preset=californiaBoy&seed=232`. The screenshots below use Chromium at 1440 × 960.

| [Before](data/before.png)                       | [After](data/after.png)                                     |
| ----------------------------------------------- | ----------------------------------------------------------- |
| ![Deployed editor](data/before.png)             | ![California selection and replay](data/after.png)          |
| ![Reviewing a recorded vowel](data/monitor.png) | ![Instrument with airway measurements](data/instrument.png) |

## Browser checks

1. At telephone quality, synthesize “One, two, three.” and edit only “two” to “eleven”. Speak reused two of three clips. Change the text again and select **Replay last take**. In a separate run with the original text as the completed take, all three clips replayed with zero reported underruns while the new input stayed intact.
2. Switch physics mode. The previous clips no longer match. Open the monitor after playback and scrub through the recording. The example vowel at 1.14 s had estimated resonances near 460, 1015 and 3115 Hz.
3. Export a WAV with reusable settings and recover the head. Play an instrument score and record the viewport with audio. The camera-free MP4 contained 1280 × 720 VP9 and Opus, 8.869 seconds. Live cameras, separate hardware microphones and iPhone sensors still need physical tests.
4. Select Amber, reload and check the layout at widths of 320, 390, 768 and 1366 CSS pixels. The selection persisted with no page-level horizontal overflow.
5. Read the Venice sentence with **English narration** and continuous physics. The downloaded WAV matched the [example](listen/venice-narrated.wav) byte for byte. Its SHA-256 was `39ac5053e00ab0bbd21ca3947e412b4cb07f8988a543e3004ba35c1c48d989fc`.
6. Speak “One, two.” as Anime Spark with seed 232, JavaScript, telephone and classic simulation. Export an untagged WAV. Switch to California Male and open the WAV with the same recipe and all named presets enabled. The waveform matched in both captures at 1920 × 1080. [Before the editor fix](data/recovery-before.png) the controls showed the old voice and an empty seed. [After the fix](data/recovery-after.png) both selectors reflected Anime Spark and the seed read 232. The browser check in `scripts/check-app-copy.mjs` also verifies these controls for a California voice.

7. At telephone quality, speak “One.” with California Boy, select 24-bit WAV and check **Include reusable head settings in this WAV**. Switch to California Girl and speak “Two.” without downloading the first take. [Before](data/settings-before.png) the second recording inherited the opt-in. [After](data/settings-after.png) only the 24-bit format persists. The `checkWavOptIn` test follows the same steps.

8. Use an untagged California Boy recording of “Hello there.”, seed 232, continuous mode and wideband PCM16. Leave the transcript blank, supply the seed and opt into the preset comparison. Chromium showed an estimate with all settings assumed. Both editors selected California Boy and the head seed was 232. Supply the text and upload the same file to verify the 16-bit waveform match. The [held-out comparisons](data/blind-held-out.jsonl) include wrong guesses.

9. Repeat the transcript comparison using the same untagged 24-bit WAV before and after the correction. [Before](data/pcm24-before.png), rounding the decoded samples to 16 bits led to a fallback estimate with 135 assumed parameters. [After](data/pcm24-after.png), Chromium reported **Matching waveform · California · boy**. The browser regression uses PCM16 for the blind comparison and PCM24 for the waveform. The [recovery tests](../../../../../../tests/head-recovery.test.js) also exercise float32.

10. With the same voice at telephone quality, select the two-mass source and speak “One.” Switch the editor to LF and replay the take. The monitor kept the two-mass controls and reported one reused clip. Speaking again showed the balanced LF illustration. Selecting classic physics for a new take showed the classic illustration. All four plays reported zero underruns.

## Synthetic capture checks in Chromium

Run `npm run example:web:dev` from the repository root and, in another terminal with Playwright Chromium installed, run `node experiments/issue-232-capture.mjs`. Pass the Vite origin as the first argument if it differs from `http://localhost:5173`. The number of samples depends on the browser clock and when the recorder stops.

Playwright exercised the browser's AudioWorklet, video tracks, canvas compositor, pop-up and MP4 encoder. The inputs below are generated in the page. These checks use no hardware permissions or external stream.

- Supply `calibrationRecorder` with a media adapter listing two inputs. Connect independent oscillators to the two channels of each `MediaStreamAudioDestinationNode` via a channel merger. Use 300 and 500 Hz on the first stream, 700 and 900 Hz on the second. After about 800 ms, all four PCM exports contained 35,328 samples at 44,100 Hz. Project the last half-second of each onto sine and cosine at all four frequencies. At four decimals, each had amplitude 1 at its own frequency and 0 at the others. The manifest recorded no gaps or failed inputs. Every track ended on stop.
- For a second microphone check, run a short synthetic clap through both channels of one stereo destination, 441 samples apart at 44,100 Hz. After stopping, [Compare clap times](../../../../../../docs/MICROPHONE-CALIBRATION.md) showed 10.00 ms for channel two. The exported JSON reported a delay of 441 frames and a correlation of 1.
- Mount `Broadcast` with two separate 160 × 120 canvas streams in place of front and rear cameras. Use `#df203f` and `#20df5a` at 10 fps. Select 15 fps output and right/bottom slots at 32%. The slot centers in the stage and the clean window matched those RGB values at 1280 × 720 and 720 × 1280. After recording the portrait view, the MP4 decoded to (223, 32, 62) and (31, 224, 89) at 0.26 s. Dropping to one slot ended only the second track. Closing the panel ended the first and closed the clean window.

Browser routing of generated streams cannot measure hardware drift, echo processing, sensor accuracy or live network delivery.

## CI investigation

| Workflow run                                                                                       | Diagnostic from downloaded logs                                                                                                                                                                               | Change                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [53192283700](https://github.com/konard/voice-simulator/actions/runs/53192283700)                  | Line 7076 reported the app dependency advisory GHSA-2xrw-5p2q-h55j.                                                                                                                                           | Applied the audited dependency locks from [PR 234](https://github.com/konard/voice-simulator/pull/234).                                                                         |
| [53194270042](https://github.com/konard/voice-simulator/actions/runs/53194270042)                  | Lines 1423, 2070 and 8604 reported an oversized lifecycle function, a reference feature error of 0.004643 and four changesets.                                                                                | Extracted viewer lifecycle handling, restored the offline waveform contract and kept one minor changeset.                                                                       |
| [53195018689](https://github.com/konard/voice-simulator/actions/runs/53195018689)                  | Node job 164729566565 lines 6377, 6552 and 6619 showed a seeded hash mismatch, split whispered stops and the “pen or nine” substitution. Preflight line 164 reported an npm trusted publisher lookup failure. | Kept the offline model default and reference vectors. Tested short whispered gaps against quiet voiced speech in JS and Rust. Publication requires package owner configuration. |
| [53196235604](https://github.com/konard/voice-simulator/actions/runs/53196235604)                  | Line 1459 reported complexity in the gesture implementation.                                                                                                                                                  | Shared the default target between integrators.                                                                                                                                  |
| [53196873409](https://github.com/konard/voice-simulator/actions/runs/53196873409)                  | Lines 2689–2690 reported a missing Podfile when Capacitor added a Swift Package Manager project.                                                                                                              | Use the same CocoaPods workspace and add command as the mobile app.                                                                                                             |
| [53200322924](https://github.com/konard/voice-simulator/actions/runs/53200322924/job/164745737980) | Release preflight job 164745737980 on main after PR 234, lines 160 and 166–168, reported HTTP 404 from the npm OIDC exchange.                                                                                 | A package owner must check the trusted publisher for `konard/voice-simulator`, workflow `release.yml`, and allow npm publish.                                                   |
