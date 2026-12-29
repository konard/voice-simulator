# Copy synthesis

```sh
voice-simulator copy speech.wav -o copy.wav --score speech-score.json
voice-simulator copy --from-score speech-score.json -o replay.wav
```

`copyRecording(samples, sampleRate, options)` analyzes mono speech and synthesizes a copy from its recognized phonemes, timing, pitch, loudness, and measured voice modes. It returns the audio, a voice file, the editable score, the recognition result, and acoustic metrics. Pass `voice` or `--voice voice.json` to reuse a fitted voice. Choose a synthesis tier with `tier` or `--tier`. `engine` renders the copy and, by its name, also selects the recognizer and the voice-fit renderer of the analysis. Set one of `impose.durations`, `impose.pitch`, `impose.loudness`, or `impose.modes` to `false` to use the corresponding synthesis defaults. Optional `refine: true` or `--refine` searches for a closer articulation. The JavaScript option `refineBudget` limits its draft renders and defaults to 200.

The optional refinement compares the proposed articulation against the
unedited score at the requested tier. It uses the aligned log-spectral
distance of the complete recording. If the draft overshoots, it tries
half and quarter adjustments. The original score is retained when no
candidate improves the distance. This costs two to four full renders
when refinement is enabled with a positive draft budget.

With the default copy controls, short English recordings at 16 kHz can recover the stock simulator voice and prosody. The copy path estimates a preset from pitch, proposes readings from the pronunciation dictionary, and uses a synthesis plan when its newly rendered waveform closely agrees with the input. Other recordings use voice fitting and recognition.

Use `renderScore(score, options)` or `--from-score` after editing the score's `segments` (IPA and times in seconds), `f0` (Hz, with zero marking unvoiced frames), or `loudness` (linear gain). `toScore(plan, recognition, voice)` also exports an existing synthesis plan. Copy quality depends on recognition and voice fitting. The CLI prints recognized text and measured differences, with `--json` for structured output.

## Known words and frequency response

For a short clip, you can give the copier the words and ask it to match
the changing spectrum. Both options default to off and work independently.

```sh
voice-simulator copy speech.wav --transcript "Hello there" --languages en \
  --match-spectrum --tier wideband --score score.json -o copy.wav
voice-simulator copy --from-score score.json -o replay.wav
```

- `transcript` (CLI `--transcript`) uses the first requested language for
  pronunciation. It plans the IPA, aligns a waveguide draft with the recording
  by dynamic time warping on mean-centred mel cepstral coefficients, then
  mixes 75% measured and 25% planned time. This preserves some duration even
  when several sounds align to one frame. Estimated phone spans reserve
  time for all subsequent releases. If even the shortest spans cannot
  fit the recording, the usual duration warnings apply.
  With `impose.durations` disabled it
  keeps planned timing. The returned text is supplied text, word and segment
  confidence is zero and there are no decoded speech modes. Use the ordinary
  recognizer to evaluate transcription or to infer modes.
- `matchSpectrum` (CLI `--match-spectrum`) fits magnitude gains after rendering.
  A verified simulator recovery skips this step. The first pass measures
  ratios of band energies. The second pass compensates for smoothing during
  replay. Each row of `score.spectrum.gains` holds integer dB changes from
  −36 to +36 for bands 62.5 Hz apart, starting at DC, every 8 ms. The analysis
  rate `score.spectrum.rate` is the lower audio rate capped at 16 kHz.
  Fitting and replay accept audio rates from 8 to 192 kHz. An edited row
  must have a gain for each band, including both endpoints.
  A 32 ms Hann window and weighted overlap-add preserve the simulated phase
  within each transform. On a higher-rate replay the extra frequencies have
  unity gain above the transition. Samples are scaled down together if needed
  to avoid clipping. The track cannot excite a silent solver.
- This is a recording-specific filter. It can convey speech content even if
  the decoder missed words. Treat scores as sensitive, allow space for 129
  numbers per frame at 16 kHz and remove `score.spectrum` after changing the
  words or timing. To inspect the fit, pass `trace(event)` and look for the
  `copy-spectrum` stage with the rate, frame and band counts. On the CLI,
  add `--verbose` to write diagnostic JSON lines to standard error. The final
  line gives the label source, phone and warning counts, sample rate, sample
  count and spectral errors. It omits the words and the audio.

For 3D renders, `openingDetail` (CLI `--opening-detail`) sets the number of
subdivisions per axis within each original tract opening sample. Choose
1 for the original sampling, 5 for a 125-fold denser integration grid or 10
for a 1,000-fold denser grid. The solver shares centreline projections across
the width and splits the tooth weight integral at the edges of the gap. The default is 5 at a spacing of 0.5 cm or finer and 1 on
coarser grids. This changes how much of each cell is open. The spacing
`dx` controls the pressure grid itself. See the [measurements and audio](case-studies/issue-230/README.md)
and the [reproduction commands](../examples/issue-230/README.md).

## Reduce background before analysis

If the recording starts with background alone, supply the length of that
interval with `noisePrefixMs` or `--noise-prefix-ms`. For example, use
`--noise-prefix-ms 400` for a 400 ms lead-in. The interval must last at
least 64 ms and end before the recording does. Leave the option off
when speech begins immediately. The interval is muted with a 16 ms
fade-in at its end. The estimator cuts out the prefix before resampling
so speech starting at its boundary cannot enter the noise estimate.
A soft spectral mask uses mean background power in bands spaced 31.25 Hz
apart, measured in 64 ms windows every 16 ms. This
helps distinguish low-frequency rumble from the first harmonic. The mask
acts up to 8 kHz and can attenuate soft consonants. The [wind experiments](case-studies/issue-230/paths.md#a-separate-voice-and-background-test)
include stronger, changing noise that the filter could only partly remove.

All analysis and the reported copy metrics then use the cleaned estimate.
Use a separate clean reference to test noise reduction. The optional
`copy-background` trace reports the prefix length. No noise sample or
prefix setting is needed to replay the score.

## Offline fitting including phase

For an offline reconstruction of **one take**, supply `matchPaths: true`
or `--match-paths`. It includes its own magnitude fit and takes precedence
over `matchSpectrum`. Verified simulator recovery needs neither filter.

```sh
voice-simulator copy speech.wav --engine js --tier wideband --match-paths \
  --verbose --score fitted.json -o fitted.wav
voice-simulator copy --from-score fitted.json --engine js -o replay.wav
```

This fits a changing impulse response to the simulated pressure. The
analysis rate is the lowest of the input rate, output rate and 16 kHz.
Quiet intervals are attenuated using a 10 ms level estimate. This cannot
isolate a speaker from overlapping noise. The renderer uses a studio
at 20 cm, compresses pressure with a signed square root and applies
`score.paths.spectrum`. It adds 74 signed, delayed copies to that signal.
`score.paths.gains` stores the extra gains as integers in units of 1/4096,
limited to ±128 and interpolated every 76 analysis samples. Negative
delays require lookahead. The `copy-paths` trace gives the rate, knot count
and tap count. The peak is bounded by one. A rate conversion may round
the last sample to the final gain row. If the track ends earlier than
that, replay rejects the incomplete response to avoid a sudden change
in level.

The response can encode intelligible speech. Treat the score like the
recording itself. It can exceed the size of a WAV by an order of magnitude.
Keep the same solver, rate, voice, seed and settings for replay. Remove
`score.paths` **before editing**. Even small pressure changes can break
cancellation and cause loud artifacts. Never combine `score.spectrum` and
`score.paths` in a score. See [the original and reconstructed words](case-studies/issue-230/paths.md)
for the accuracy and limits of this method.

## Pitch and voicing

The pitch tracker measures both the vibration frequency and the stretches
without regular vibration. Interpolating frequency through a break can
leave the folds vibrating when the recognized IPA predicts a long vowel.
When pitch measurements are available, all tiers now save a `voicing`
track. Its values scale the planned fold vibration from zero to one with
5 ms smoothing in each direction. The renderer still simulates airflow
and consonant noise. The score carries no audio samples.

A voiced measurement cannot by itself scale a zero to a nonzero value.
If an audible, non-whispered stretch has planned voicing below 0.05
and measured gain above 0.5 continuously for at least 100 ms, the
renderer restores some fold vibration throughout that stretch. Edit
`voicing.floor` to choose the minimum before applying the gain (0 to 1).
New copies use 0.5. Omitting it or setting it to zero keeps the original
multiplicative behavior. Brief closures elsewhere remain unchanged.

Edit `voicing` alongside `f0` to change where vibration starts or stops.
Set `impose: { voicing: false }` to retain the planned voicing and still
copy the pitch contour. Disabling pitch also disables the voicing track.
When the tracker finds no pitch anywhere, the plan retains its voicing.
Verified simulator replays continue to use their recovered plan.

A phone can stretch to three times its planned duration. If the next
phone starts later, the copier inserts a gap without moving either phone
boundary. When that gap has no source pause, the boundary is voiced and
the measured voicing gain stays above 0.5 for at least 100 ms, the
copier holds the boundary pressure and voicing during those frames. It
keeps explicit pauses, whispered spans and muted score edits. Setting
`voicing.floor` to zero disables this recovery too.

### Whisper and whispery speech

A partial whisper mixes periodic vibration and noise. The copier uses
measured pitch there. A full whisper excludes measured pitch but keeps
the source drive needed for breath noise. The regression in
`tests/copy.test.js` checks the source, rendered audio and score replay.

Run `node experiments/issue-83-pitch-gaps.mjs en-02` to compare input
pitch trackers at the same window centres. Autocorrelation missed 7 of
201 frames that YIN called voiced and reported 55 additional frames.
Two partially whispered spans covering 1.22 seconds were dropping
pitch information after tracking. With the Rust/Wasm build, run
`node experiments/issue-83-copy-modes.mjs en-02` and compare the
`all` row against the same command with the copier from `c7aec8de`.
At medium with seed 1, missed voiced frames fell from 156 to 91,
voicing error from 44.9% to 34.0%, MCD from 78.276 to 75.771 dB and
LSD from 13.349 to 12.137 dB. Pitch RMSE rose from 43.944 to 87.958
cents on the changed set of jointly voiced frames. These results
describe a single development recording.

### Checking sustained voicing

Run `node experiments/issue-83-voicing.mjs hi-01 zh-01 ru-01` after
building Rust/Wasm. This keeps the measured voice, timing, recognition
and modes fixed, then matches loudness and renders the score at medium
with seed 1. These are development recordings.

| Recording | Floor   | F0 RMSE (cents) | Voicing error | MCD (dB)      | LSD (dB)      |
| --------- | ------- | --------------- | ------------- | ------------- | ------------- |
| hi-01     | 0 → 0.5 | 247.7 → 192.5   | 21.7% → 21.7% | 68.15 → 66.15 | 8.10 → 8.03   |
| zh-01     | 0 → 0.5 | 720.1 → 580.4   | 24.8% → 21.4% | 75.62 → 76.23 | 10.57 → 10.49 |
| ru-01     | both    | 280.9           | 23.2%         | 60.39         | 9.16          |

Mandarin pitch improved while MCD increased. No sustained conflict
occurred on the Russian clip. Applying the floor to every brief
mismatch raised pitch error to 529 cents there.

## Recorded pauses

The two level correction passes compare 25 ms RMS windows within 40 dB
of each track’s peak. A retimed vowel can extend into a recorded pause
where the level correction is inactive. After both passes, the copier
tapers the gain to zero over 10 ms inside runs of at least 40 ms at
least 60 dB below the recording’s peak. The extra margin protects quiet
speech. This requires at least one non-silent window and is skipped when
`impose.loudness` is false.

Zero on the editable `loudness` track now silences pressure, frication,
aspiration and fold vibration, including on replay of existing scores.
Run `node --test tests/copy.test.js` to check a 300 ms pause inside
a vowel, a 10 ms dip, and replay after saving the score as JSON.

After building Wasm, compare the original two passes against the pause
rule with `node experiments/issue-83-voicing.mjs --pauses en-02 hi-01`.
On en-02 at medium, MCD fell from 78.483 to 78.276 dB and LSD from
13.358 to 13.349 dB. On hi-01 MCD rose from 66.146 to 66.152 dB and
LSD stayed at 8.031 dB. Neither recording changed in pitch error or
voicing error at the precision printed by the command.

## Choosing the fold settings

An automatic fit can count the noise in the recording twice, once as a
speaker trait and again in the recognized phonation and consonants.
With measured pitch, timing and modes enabled, the copier renders two
16 kHz drafts of up to five seconds. One uses the fit. The other resets just tenseness, breathiness,
jitter, shimmer and aspiration to their modal defaults. It keeps that
alternative only if it lowers log-spectral distance. Both use the same
fitted tract, pitch, articulation offsets and timing. Explicitly supplied
voices bypass the comparison.

A partial whisper halves the pulse amplitude and adds 6 dB of turbulent
noise. If the probe includes this mode and loudness matching is active,
the copier compares the candidates after matching gain and applying
any requested voicing mask. It tries one further draft with a quarter
of the better candidate’s aspiration amplitude to compensate for the
change in noise relative to the pulses. It keeps this draft only if the
distance falls. The score retains the recognized modes. Since aspiration
affects the whole voice, any full whisper in the recording disables this
extra search. In JavaScript, pass `trace: console.log` to `copyRecording`
to inspect the three distances in dB when this comparison runs.

Lower spectral error in the short draft can make syllables harder to
recover from the full copy. On waveguide tiers without articulation
refinement, the copier renders both versions when the quieter draft
wins. Each replay uses its own gain track. It recognizes each version
and compares syllable starts with the input score. It restores the
standard aspiration if that gives lower mean absolute timing error or
if only that replay has aligned syllables. In a tie it keeps the draft
with the lower spectral error. The `copy-timing` trace reports both
errors in milliseconds and the resulting choice. This comparison can
cost an extra render and recognition pass. It does not tell us whether
the original transcription was accurate.

Run `node experiments/issue-83-copy-controls.mjs` to compare both sources
on the first English and Russian recordings. In the earlier source comparison,
the selected source reduced medium-tier pitch error from 1,293 to 322 cents
on en-01 and from 483 to 223 cents on ru-01. The two clips were used during
development. They are not held-out listening results.

## Two short recordings before the session and pitch updates

With the Rust engine built, run
`node experiments/issue-83-copy-compare.mjs` to compare the first English
and Russian golden recordings at the medium tier. The script checks that
both runs use the same recognized IPA, segments, voice and modes. Only
the voicing option changes. Loudness matching follows that step.

| Recording |   Voicing error | F0 RMSE (cents) |      MCD (dB) |     LSD (dB) |
| --------- | --------------: | --------------: | ------------: | -----------: |
| en-01     | 29.89% → 16.01% |   373.0 → 321.7 | 68.48 → 65.17 | 9.93 → 10.11 |
| ru-01     | 29.96% → 23.63% |   347.4 → 222.9 | 61.21 → 60.87 | 10.32 → 9.14 |

The [saved comparison](../experiments/issue-83-copy-compare.txt) shows
fewer voicing errors and closer pitch contours in these two cases. The
English log-spectral distance increased slightly. Both examples still
miss the 100-cent and 10% voicing targets. These unreviewed examples
cannot establish perceptual quality, recognition accuracy or performance
across the corpus. Timing includes a second recognition pass and can
change when the recognizer hears different words.

The [copy synthesis report](reports/copy-synthesis.md) records the objective results for the public-domain golden recordings at medium and studio quality.
