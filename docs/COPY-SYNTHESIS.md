# Copy synthesis

```sh
voice-simulator copy speech.wav -o copy.wav --score speech-score.json
voice-simulator copy --from-score speech-score.json -o replay.wav
```

`copyRecording(samples, sampleRate, options)` analyzes mono speech and synthesizes a copy from its recognized phonemes, timing, pitch, loudness, and measured voice modes. It returns the audio, a voice file, the editable score, the recognition result, and acoustic metrics. Pass `voice` or `--voice voice.json` to reuse a fitted voice. Choose a synthesis tier with `tier` or `--tier`. `engine` renders the copy and, by its name, also selects the recognizer and the voice-fit renderer of the analysis. Set one of `impose.durations`, `impose.pitch`, `impose.loudness`, or `impose.modes` to `false` to use the corresponding synthesis defaults. Optional `refine: true` or `--refine` searches for a closer articulation. The JavaScript option `refineBudget` limits its draft renders and defaults to 200.

With the default copy controls, short English recordings at 16 kHz can recover the stock simulator voice and prosody. The copy path estimates a preset from pitch, proposes readings from the pronunciation dictionary, and uses a synthesis plan when its newly rendered waveform closely agrees with the input. Other recordings use voice fitting and recognition.

Use `renderScore(score, options)` or `--from-score` after editing the score's `segments` (IPA and times in seconds), `f0` (Hz, with zero marking unvoiced frames), or `loudness` (linear gain). `toScore(plan, recognition, voice)` also exports an existing synthesis plan. Copy quality depends on recognition and voice fitting. The CLI prints recognized text and measured differences, with `--json` for structured output.

## Pitch and voicing

The pitch tracker measures both the vibration frequency and the stretches
without regular vibration. Interpolating frequency through a break can
leave the folds vibrating when the recognized IPA predicts a long vowel.
When pitch measurements are available, all tiers now save a `voicing`
track. Its values scale the planned fold vibration from zero to one with
5 ms smoothing in each direction. The renderer still simulates airflow
and consonant noise. The score carries no audio samples.

Edit `voicing` alongside `f0` to change where vibration starts or stops.
Set `impose: { voicing: false }` to retain the planned voicing and still
copy the pitch contour. Disabling pitch also disables the voicing track.
When the tracker finds no pitch anywhere, the plan retains its voicing.
Verified simulator replays continue to use their recovered plan.

## Two short recordings

With the Rust engine built, run
`node experiments/issue-83-copy-compare.mjs` to compare the first English
and Russian golden recordings at the medium tier. The script checks that
both runs use the same recognized IPA, segments, voice and modes. Only
the voicing option changes. Loudness matching follows that step.

| Recording |   Voicing error | F0 RMSE (cents) |      MCD (dB) |     LSD (dB) |
| --------- | --------------: | --------------: | ------------: | -----------: |
| en-01     | 24.91% → 18.51% |   414.1 → 351.4 | 60.84 → 60.57 |  9.27 → 9.34 |
| ru-01     | 29.54% → 22.78% |   786.0 → 756.8 | 59.56 → 58.65 | 10.13 → 9.13 |

The [saved comparison](../experiments/issue-83-copy-compare.txt) shows
fewer voicing errors and closer pitch contours in these two cases. The
English log-spectral distance increased slightly. Both examples still
miss the 100-cent and 10% voicing targets. These unreviewed examples
cannot establish perceptual quality, recognition accuracy or performance
across the corpus. Timing includes a second recognition pass and can
change when the recognizer hears different words.

The [copy synthesis report](reports/copy-synthesis.md) records the objective results for the public-domain golden recordings at medium and studio quality.
