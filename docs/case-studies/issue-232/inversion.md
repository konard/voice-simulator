# Issue 232 · What can a WAV tell us about a head?

The simulator can restore its own head settings or search a finite bank of known voices. For arbitrary speech it can offer a plausible model. A recording cannot establish a unique facial surface. [Atal et al.](https://doi.org/10.1121/1.381848) found multiple vocal tract shapes for the same sound. [Their compensatory articulation experiment](https://doi.org/10.1121/1.2003527) held the first three formant frequencies and amplitudes fixed while changing tract areas. Recovering external anatomy adds still more unknowns. Paired, consented scans and audio would provide independent measurements of some of those dimensions.

## Try a round trip

1. Select a California preset and reset it, or keep its randomized settings and note the displayed seed. Keep the default source, microphone and room. Choose JavaScript and a fixed wideband tier. Speak one short English sentence such as “Hello there.” Wait until rendering finishes.
2. Download WAV with the optional head checkbox clear. Change the editor to another head.
3. In **Recover head from WAV**, confirm you have permission and open the optional California comparison. Enter the original text, select the same language, tier and physics mode and enter the original seed, leaving it empty for a reset preset. Select the downloaded file. If a dictionary supplied a different pronunciation, enter the original displayed IPA and check IPA.
4. The app identifies a waveform match or reports an estimate. Inspect the updated model or export OBJ. To try estimation alone, clear the sentence and load the same file again.
5. If the file came from a known simulator preset but you have lost the text, leave the sentence blank and check **This recording used a simulator preset**. Supply the head seed if the source was randomized. The app loads all controls from the closest candidate, even when the choice is wrong. Uncheck this box for ordinary recordings.

The UI tests the four California voices on the JavaScript waveguide with default voice and listening settings. **Include all other named presets** expands the search. **Cancel** stops the worker and leaves the current voice intact. Ordinary text uses the same phrase boundaries as **Speak**. A match selects that preset and seed in both editors. Adaptive tier changes, different engines, pronunciation changes, custom voices, effects or processing the WAV can defeat matching. The library accepts other synthesis options and preset lists.

## Interpreting results

- **Waveform match.** With a transcript, `estimateHead(samples, sampleRate, {transcript, synthesis, headSeed})` synthesizes each candidate. Give it a string for a single render or an ordered array of strings for independently rendered clips. It requires the same rate, length and every sample at the specified precision. Set `waveformPrecision` to `pcm16` (default), `pcm24` or `float32` to match the source. Comparing decoded PCM24 at 16 bits can introduce double rounding. The app selects the precision automatically for its three WAV formats. It returns the first matching candidate. This rule permits differences below quantization precision. Omit `headSeed` for preset centers. Set it to reproduce randomized head generation. The synthesis seed separately controls excitation noise. The app uses strings for both and uses the empty string for the excitation seed after a reset.
- **Estimate.** Without a match, the existing statistical fitter reads up to ten seconds of speech. For each preset in the search the fitter tests eleven body sizes, minimizing squared pitch and tract-length residuals scaled by three semitones and one centimetre. It keeps fitted controls, fills unobserved anatomy from the winning preset and lists assumed keys in `assumed`. The selected template says nothing definitive about a person's age or sex. Insufficient voiced speech fails explicitly.
- **Preset estimate.** Without a transcript, `estimateHead(samples, sampleRate, {presetOnly: true, headSeed})` returns `method: 'template'`. All controls are assumed. Use this only when you expect the source to be one of the supplied presets. A transcript takes precedence and a mismatch returns the general fit.
- **Saved settings.** Check **Include reusable head settings in this WAV** before downloading a custom render. The opt-in resets on download, format change or a new take, including a replay. The app stores the rendered head even if the editor has since changed. Loading this file restores its settings without fitting. **Ignore saved settings** bypasses the metadata. Only share tagged WAVs if you want recipients to have reusable voice parameters.

`embedWavHead` appends a private, final `vsHd` RIFF chunk containing version 1 UTF-8 JSON of normalized numeric head controls and a little-endian Adler-32 covering the preceding file bytes through the JSON. Unknown input fields such as a transcript, file name or seed are excluded. The PCM is unchanged. `readWavHead` returns null for an untagged complete WAV. It rejects corrupt records, payloads above 32 KiB, incompatible parameter sets and out-of-range values. The checksum detects accidental edits. Anyone can author a record, so its contents are unverified. Transcoding may remove the chunk. The app processes WAVs up to 16 MiB locally. A saved head reproduces the static model under the same geometry implementation and detail level. It does not preserve a whole animation, recording environment or renderer version.

## Comparing candidates without a transcript

The general fitter estimates pitch and tract length from the recording. Those two dimensions overlap between California presets, and a short sentence with a falling pitch accent can spend most of its time above the speaker's baseline. For a closed set of known simulator voices, compare like measurements from both sides.

For each candidate, synthesize the same five voiced syllables at the input's working rate (8, 11.025 or 16 kHz). Track pitch in the first ten seconds of input and in the probe. Compare the 90th percentiles of voiced pitch to capture accents with less influence from a final fall or a single high frame. For each 25 ms window within 20 dB of peak energy, find the probe window with the closest mel cepstral coefficients 1 through 13. Omitting coefficient zero reduces sensitivity to gain. Add the mean Euclidean distance to the squared difference in semitones and pick the lowest score. The weighting is a heuristic. There is no confidence threshold or identity claim.

Run `node experiments/issue-232-blind.mjs --held-out` for the [per-recording results](../../../dev/log/issues/232/pulls/235/data/blind-held-out.jsonl). Six English sentences separate from the development set use four California voices, both physics modes and both telephone and wideband PCM16. The picker gets the physics mode. On three sentences it also gets the known randomization seed. The general fitter uses neither. The first column of results counts correct preset labels in the general fit. The last counts complete settings recovered by the preset comparison.

| Source                                  | Renders | General fit | Preset comparison |
| --------------------------------------- | ------: | ----------: | ----------------: |
| Centered presets                        |      48 |          25 |                43 |
| Randomized, seed supplied to comparison |      48 |          22 |                29 |

The result depends on the sentence. On “Where is my cap?” both the adult woman and the boy were mistaken for the girl at both rates and with both models. The 96 renders repeat voices and sentences. They give no estimate of accuracy on unrelated human speech, unknown seeds or other languages.

## Controlled check

Run `node experiments/issue-232-head-recovery.mjs`. The test uses the four centered California presets, “Hello there.”, wideband, numeric synthesis seed 1 and untagged mono PCM16. These are four synthetic observations of one sentence, with the generating preset in the search bank.

| Generated preset       | Nearest template without text | Same OBJ with render recipe |
| ---------------------- | ----------------------------- | --------------------------- |
| California adult man   | Adult man                     | Yes                         |
| California adult woman | Adult woman                   | Yes                         |
| California boy         | Adult woman                   | Yes                         |
| California girl        | Adult woman                   | Yes                         |

A second test holds the same continuous wideband JavaScript render fixed and changes only `headWidth` from 1.06 to 0.93 in the California Male head. The OBJ geometry changes. All 20,094 floating-point samples remain identical. The waveguide operates on cross-sectional areas and lengths. It does not resolve scattering around the outer skull. The two heads consequently produce the same match in this experiment. Only the opt-in settings preserve which width was used. This is a counterexample to unique reconstruction even inside the simulator. It makes no prediction about a microphone in a 3D reflection field.

The overlapping pitch and length ranges explain why the nearest template alone is a weak identifier. The four matching OBJ strings establish a controlled round trip for those candidates. They do not measure accuracy on human speech. A next evaluation should hold out speakers and sentences and measure errors against scans, reporting fitted and assumed controls separately.

`node --test tests/head-recovery.test.js tests/universal-app-export.test.js` also exercises the app worker protocol, seeded preset recovery, rejection of a change to the final sample of a multi-phrase recording, damaged files, silence and optional settings at all three WAV export depths.
