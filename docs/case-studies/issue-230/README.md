# Why more 3D detail alone does not reproduce a voice

[Issue 230](https://github.com/konard/voice-simulator/issues/230) · [Pull request 231](https://github.com/konard/voice-simulator/pull/231) · [Recordings and run logs](../../../dev/log/issues/230/pulls/231/README.md) · [Run the example](../../../examples/issue-230/README.md)

Start with **1.5 seconds** of LJ037-0171. Listen at a comfortable level to the
[recording][ref], the [physical draft][plain] and the [same score with measured gains][matched].
Then compare [new words from the same reader][held] with the
[text-only simulation][new]. The second comparison is the harder task. No
target recording is available to the synthesizer when it speaks new words.

I heard a muffled, uneven voice in the drafts from all three solvers.
The guided copy made “the examination” easier to follow. The Apollo copy
retained the pauses and pitch movement but had a buzzy quality and weak
consonants. New text still sounded mechanical, particularly across abrupt
changes of level. These observations come from listening during development.
No blind human listeners rated these files. Pleasantness, indistinguishability
and 99% agreement on arbitrary text remain unverified.

## Sequence and requirements

Times are UTC on 28 December 2026. The [issue snapshot][issue], [timeline][events]
and [PR timeline][history] preserve the original description and events.

- At 12:08 the author reported poor sound across dimensions, supplied two
  Common Voice sentences and pointed to a single-reader dataset. The issue
  acquired labels and a type. No child issue or additional comment supplied a
  different acceptance test.
- The draft PR opened at 12:16. By 12:26 two LJ passages and the yellow-fish
  clip were pinned. The original geometry probe gave identical results
  whichever subdivision was requested.
- At 12:31 the shared opening model changed. The scalar Wasm and narrow-band
  checks started on that revision. By 12:41 a search over physical settings
  had produced one candidate voice. Its upper bands improved on the training
  phrase and its pitch on new text still differed substantially.
- At 12:43 the copier gained explicit transcript alignment and an optional
  magnitude response. Subsequent controls held articulation fixed while
  changing solvers, and varied the pressure grid independently.
- By 12:59 the text-only example could reuse one small table on a new
  sentence. The Common Voice search found the Apollo clip in training
  archive 9. At 13:01 a clean fetch verified both MP3s and their exact text
  ranges. Listening and measurement used the decoded, untrimmed clips.
- At 13:16 an independent integral exposed errors where a voxel crosses
  the incisor edge. By 13:20 the geometry code split those intervals.
  We repeated the same pressure and listening controls.
- At 13:24 we tried changing the pitch and expression parameters. By 13:28
  we had also tested the unchanged reader on the first four Bookbot clips.
- From 13:30 to 13:35 we tried enforcing vowel resonances during the
  simulation, then varied the source, filter strength and sampling rate.
- At 13:41 the first listening kit was ready. By 13:56 the second CPU
  benchmark and the unaltered 8 kHz measurements were archived.
- From 14:12 to 14:18 we compared pitch traces and fit four controls on six
  passages. At 14:19 we tested them on the next four Bookbot readings.
- From 14:23 to 14:26 we repeated the frequency calibration with the new
  pitch settings and added a third passage to the listening kit.

| Request                                                         | Cause or constraint                                                                                                                 | Evidence and disposition                                                                                                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find redistributable examples and explain Mozilla access        | The listening page presents a task. A sentence can have many recordings.                                                            | Both sentences, matching public takes and retrieval instructions are below. The exact listening events cannot be identified from the words.                                     |
| Investigate Bookbot and focus on one speaker first              | Aggregate scores mix vocal anatomy, recording conditions and words.                                                                 | Ten LJ excerpts. One sets the head and first table. Six set the phrase controls and second table. The male example uses the existing preset.                                    |
| Isolate a small example, iterate and listen                     | A complete rendering changes excitation, timing and filtering together.                                                             | Short score ablation, separate vowel onset and six fixed-gesture renders. Audio, scripts, gains and measurements are archived.                                                  |
| Increase 3D detail by roughly 100 to 1,000 times and run on CPU | The old opening model sampled a curved boundary sparsely. A finer propagation grid is also more expensive per second.               | 125× and 1,000× opening quadrature and a separate 113× pressure-cell probe ran on CPU. Mean weight error near the teeth fell over 1,000×. Overall physical accuracy is unknown. |
| Approach real speech on any text and reconstruct it perfectly   | A transcript omits the performance and recording conditions. Phase and detailed excitation remain different even for a guided copy. | New-text and guided measurements below miss a 1% waveform-error goal. Perception needs blind listeners. Both goals are open.                                                    |
| Add presets for different people only after one is solved       | The first reader still misses the goal.                                                                                             | One portable example voice and no expansion of the speaker list. Require independent sentences and listening evidence before adding people.                                     |
| Check current research, reusable libraries and related projects | Many inverse models depend on unavailable geometry or a neural estimator.                                                           | The research review below separates usable signal processing from incompatible methods. No reproducible defect in another project was found.                                    |
| Capture logs, diagnostics and cover affected paths              | A final waveform alone cannot distinguish timing, excitation, filtering and solver errors.                                          | Public data and run records are [indexed here][index]. The CLI, score, JS renderer, worker cache and Rust model builder share the controls. A trace callback is opt-in.         |

## Find the two recordings

The [Common Voice listening interface](https://commonvoice.mozilla.org/en/listen)
does not provide a stable filename for a quoted sentence. The
[original English sentence corpus](https://github.com/common-voice/common-voice/blob/8ad2d862a1bf55ef77f8e86c1858296a7fae6ec7/server/data/en/wiki.en.txt)
contains the Apollo text. Audio lookup needs an index that also has a
`path` field. We used the repository's existing [CC0 Common Voice 22.0 mirror][cv],
pinned to a revision. This does not change the [policy for other releases](../../../datasets/refused.json).

| Requested words                                                            | Recording                 | Text alone                                                  | With the recording                    |
| -------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------- | ------------------------------------- |
| It would once again carry a boilerplate Apollo Command and Service Module. | [23802082, train][apollo] | [LJ head][ahead] and [LJ head with phone response][aphones] | [Plain][aplain] and [matched][amatch] |
| The yellow fish swam across the lake.                                      | [18399610, test][fish]    | [Stock male][male]                                          | Reserved as a control                 |

The [validated index matches][matches] show multiple yellow-fish takes.
For Apollo neither test nor development supplied the sentence. Searching
the validated index identified a female-labelled recording. The MP3 is in
`en_train_9.tar`. This was a targeted search, stopped at a matching example.
No contributor identifier is needed.

```sh
node scripts/datasets.mjs fetch common-voice-22-apollo common-voice-22-yellow ljspeech-excerpts ljspeech-bookbot
node scripts/datasets.mjs verify common-voice-22-apollo common-voice-22-yellow ljspeech-excerpts ljspeech-bookbot
```

The [registry](../../../datasets/registry.json) fixes offsets, byte counts,
licence evidence and SHA-256 digests. The two MP3s and two sentence ranges
together need 73,353 bytes. To repeat discovery, search the fourth TSV field
and take the path from the second. Request overlapping ranges to cover partial
rows. Tar entries within each shard are sorted lexically. Probe aligned 512-byte
headers, compare the basename and skip the padded body using the octal length.
The scripts below reproduce the two successful searches.

```sh
bash experiments/issue-230-find.sh 238180034 242378433
node experiments/issue-230-clip.mjs dev/log/issues/230/pulls/231/data/train-shards.json 9
node experiments/issue-230-clip.mjs
```

The [Bookbot version](https://huggingface.co/datasets/bookbot/ljspeech_phonemes)
includes phoneme labels for 13,100 examples. The original [LJ Speech release][lj]
states the public-domain status and hosts individual examples. We took
two of those directly. The split is recorded in [speech.json][split]. We
also downloaded [the first four rows][rows] from Bookbot after choosing
the head and [four more][heldrows] after choosing the pitch contour.
We used the project's own text-to-IPA path throughout. The registry pins
the text digest for all eight rows. The two manifests record the digest
of each WAV.

## What changes on new text

The 16 kHz JS waveguide starts from the female head. The six normalized
energy bands span 0, 250, 500, 1,000, 2,000, 4,000 and 8,000 Hz. In the
highest band the recording had −11.08 dB and the stock voice −27.20 dB.
The ordinary voice fit produced −26.72 dB and read the calibration line in
86% of the recorded duration. The [32 trials][trials] varied pitch, source
tension, leakage, airflow noise, losses, timing and expression. Ranking
combined band error, spectral and pitch distances, duration and voiced share.
The chosen head gave −16.34 dB and reduced RMS band error from 9.41 to 3.98 dB.

One fixed equalizer across the whole sentence made log-spectral distance
worse at all three tested spacings. We then aligned the calibration draft
and the recording with dynamic time warping (DTW) on mel cepstra. For each
IPA base we averaged clipped log-energy differences in 13 triangular bands,
adding four zero observations to shrink sparse estimates. The [table][table]
contains 28 rows and no timing. The first sweep tried strengths 0, 0.5,
1 and 1.5. The next used five frames of smoothing and compared fixed gains
with adjustment towards the observed mean energy of the phone. Fixed gains
won on calibration. Files [response.log][static], [phones.log][phones] and
[balance.log][balance] retain the unsuccessful settings too.

| Text and input                  | LSD, dB ↓ | MCD ↓ | F0 RMSE, cents ↓ | Relative waveform error ↓ |
| ------------------------------- | --------: | ----: | ---------------: | ------------------------: |
| LJ037-0171, stock               |     11.09 | 65.43 |              503 |                     2.606 |
| Calibration, fitted head        |     10.36 | 61.58 |              491 |                     1.917 |
| Calibration, head and IPA table |      9.23 | 48.35 |              550 |                     1.507 |
| LJ025-0076, stock               |     11.12 | 68.66 |              542 |                     2.691 |
| Held out, fitted head           |     11.63 | 63.33 |              590 |                     1.944 |
| Held out, head and IPA table    |     10.92 | 57.92 |              557 |                     1.293 |
| Apollo, LJ head alone           |     10.89 | 62.18 |              515 |                     1.699 |
| Yellow fish, stock male         |     14.46 | 85.07 |              389 |                     1.421 |

[Full results][speech] include IPA, formant and timing diagnostics.
The second LJ sentence was inspected during development and excluded from
parameter fitting. It is a regression example, too small for a population
claim. The extra high-frequency energy addresses one measured difference.
Pitch and emphasis across words still need a model of the speaker's prosody.
The two Common Voice speakers have different heads and recording conditions.

A [24-trial search][expression] then varied the pitch, accent, declination,
jitter, shimmer, larynx response and speaking rate with the IPA table
fixed. The best calibration score reduced pitch error from 550 to 485 cents
on LJ037-0171. On [LJ025-0076][rejected] pitch error rose from 557 to 630
cents and LSD from 10.92 to 11.05 dB. We kept the earlier settings.

### Four further passages from Bookbot

The first four rows are a consecutive passage, split into clips from 1.9 to
9.7 seconds long. Each row has equal weight in the [averages][bookbot].
The first two runs take only the text. The next two use the recording to
derive the score. Only the last adds the measured spectral response.

| Input for LJ001-0001 through LJ001-0004 | LSD, dB ↓ | MCD ↓ | F0 RMSE, cents ↓ | Voicing disagreement ↓ | Relative waveform error ↓ |
| --------------------------------------- | --------: | ----: | ---------------: | ---------------------: | ------------------------: |
| Stock female                            |     10.77 | 65.58 |              530 |                  17.8% |                     2.056 |
| Fixed reader                            |      9.75 | 56.37 |              588 |                  20.1% |                     1.308 |
| Plain score                             |      9.35 | 61.76 |              286 |                  16.6% |                     1.447 |
| Matched score                           |      4.27 | 14.71 |              179 |                   6.3% |                     1.462 |

Listen to “in being comparatively modern” in [the recording][modern],
[stock][mstock], [the reader][mreader], [the plain score][mplain] and
[the matched score][mmatch]. I could follow the words in the last one.
They were hard to make out in both text-only versions. The reader reduced
MCD on every clip, yet pitch error rose on all four. On the shortest clip
its LSD even went up by 0.002 dB. With the recording, gain matching lowered
MCD again but increased the waveform error. None of the spectral improvements
alone establish intelligibility or faithful reconstruction.

### Can measured vowel resonances help?

The pitch and consonant errors prompted a second text-only experiment.
The [resonance example][rescode] uses the first three [Hillenbrand female
vowel formants][norms] as centres of broad peaks. For nasals and glides we
set approximate centres by hand. A separate noise peak represents the place
of articulation of each consonant. Its target level falls during a stop
closure. These widths, levels and transition times are hypotheses. The
filters act only on the waveguide output, including its turbulence.

Every 8 ms we compare power within 125 Hz either side of each band centre
against this envelope. We blend targets within 28 ms of a phone boundary.
This keeps more of each simulated harmonic than matching every Fourier bin.
A [sweep][ressweep] on LJ037-0171 tried five source settings and two
strengths with three amounts of the IPA correction. The selected settings
move 55% of the way towards the target in dB and apply the phone table at
unit strength. Running the waveguide at 24 kHz before resampling to 16 kHz
moves the output low-pass transition above the analysis band. This reduced
calibration MCD from 46.19 to 44.44. [Both rates][reslog] are recorded.

| Text only, with resonances                     | LSD, dB ↓ | MCD ↓ | F0 RMSE, cents ↓ | Relative waveform error ↓ |
| ---------------------------------------------- | --------: | ----: | ---------------: | ------------------------: |
| [LJ037-0171][restrain]                         |      9.83 | 44.44 |              417 |                     1.246 |
| [LJ025-0076][resheld]                          |     11.24 | 52.56 |              551 |                     1.288 |
| Four Bookbot clips, [short example][resmodern] |     10.38 | 48.82 |              576 |                     1.121 |
| [Apollo][resapollo]                            |     10.44 | 49.01 |              355 |                     1.192 |

I could follow more of the Apollo sentence and the opening of the book.
Some consonants still disappeared and the voice sounded mechanical.
On the four passages the new example reduced mean MCD from 56.37 to 48.82
and pitch error from 588 to 576 cents. LSD rose from 9.75 to 10.38 dB.
This is an option in the example. The default comparison remains available.
We had already heard some of these clips while designing the filter. They
can illustrate tradeoffs but cannot serve as a fresh blind evaluation.

### How much of the pitch pattern transfers to new words?

The [pitch traces][contour] split each reading and its planned pitch into
16 equal intervals. For LJ001-0001 the opening median was 337 Hz in the
recording and 250 Hz in the plan. A [first sweep][sweeppitch] of eight
phrase shapes failed to improve pitch error on LJ037-0171. Its best result
was 431 cents against 417. A [six-semitone opening][firstpitch] brought
Apollo down from 355 to 276 cents but raised LJ025-0076 from 551 to 659.

We then [fit four parameters][fitpitch] using the two original LJ readings
and the first four Bookbot rows. **LJ025-0076 is a calibration item for
this experiment.** We aligned each known transcript with its recording.
The [fit](../../../experiments/issue-230-fit-phrasing.mjs) gives each clip
equal weight across 2,272 voiced frames between 100 and 400 Hz. At synthesis
time the [contour](../../../examples/issue-230/phrasing.mjs) starts each
intonation phrase 3.47 semitones above a 207 Hz base, lets that rise decay
as a Gaussian and subtracts up to 0.51 semitones across the phrase.
It retains 33% of the planner's pitch variation in semitones, the lower
bound we allowed. No recording is used when speaking new words.

[Pitch error][pitchscores] fell from 576 to 486 cents on average on the
first four Bookbot passages and rose from 417 to 485 on LJ037-0171.
We froze the pitch parameters in 0d9efb1f before [fetching][fetchpitch]
LJ001-0005 through LJ001-0008. On [these four][heldpitch], pitch error
fell on three but rose from 391 to 442 cents on the shortest. Spectral
distance increased on all four compared with the resonance filter alone.

The old frequency correction had been measured before changing the
source, sampling rate and vowel filter. We [recomputed it][bandfit] on
the six calibration items after applying all three changes and the new
pitch settings. Each of the 35 IPA bases gets 13 gains. We compared
strengths 0, 0.75, 1, 1.25 and 1.5 using mean LSD + MCD/10 + pitch
RMSE in cents/500. The lowest calibration cost was 14.89 at 1.5.
The [new comparison][refitheld] reuses the same four separate passages.
Their scores did not enter the fit, but we had seen their pitch results
before deciding to revisit the frequency correction.

| Four passages, mean per clip       | LSD, dB ↓ | MCD ↓ | F0 RMSE, cents ↓ | Voicing mismatch ↓ | Relative error ↓ |
| ---------------------------------- | --------: | ----: | ---------------: | -----------------: | ---------------: |
| [Stock][pstock]                    |     10.61 | 65.24 |              515 |              21.6% |            2.011 |
| [First reader][preader]            |     10.60 | 57.94 |              555 |              22.8% |            1.309 |
| [With resonances][pres]            |     10.43 | 50.33 |              524 |              20.2% |            1.135 |
| [Add phrase pitch][ppitch]         |     10.69 | 50.23 |              494 |              20.3% |            1.131 |
| [Recalibrate the response][prefit] |      9.97 | 46.73 |              499 |              20.3% |            1.192 |

Listen to [“has never been surpassed”][psource] and the five versions
linked in the table. The last one is `--phrasing`. Its final consonants
were easier for me to hear. The voice still buzzed and syllables sounded
disconnected. LSD and MCD improved on all four relative to the pitch-only
change. Waveform error rose on all four. The [Apollo render][papollo]
had [250 cents of pitch error][refitscores] against a different person's
reading. This cannot establish a speaker match.

## What the recording contributes

A supplied transcript gives pronunciation and order. An aligned draft gives
duration estimates, with a quarter of each planned interval retained where
DTW collapses several sounds onto a frame. Measured pitch, voicing and
loudness still leave a large error in spectral shape. The optional response
compares band energies in 32 ms windows with an 8 ms hop. It applies bounded
whole-dB changes to the **simulated** complex spectrum. A second pass
compensates for overlap and interpolation. See the [score format][guide].

| Same short LJ score            | LSD, dB |   MCD | F0 RMSE, cents |
| ------------------------------ | ------: | ----: | -------------: |
| [No filter][plain]             |   11.53 | 65.96 |            232 |
| 200 Hz spacing, one pass       |    7.60 | 27.62 |            250 |
| 100 Hz, one pass               |    7.01 | 23.66 |             83 |
| 62.5 Hz, one pass              |    6.58 | 22.78 |             82 |
| [62.5 Hz, two passes][matched] |    6.20 | 21.20 |             23 |

In [known.log][known] the final pitch correlation is 0.9987 on 78 jointly
voiced frames. Voicing disagrees in 16.2% of frames. Waveform error only
falls from 1.450 to 1.378. [With automatic decoding][blind] the labels
are wrong even though the filter reaches 5.40 dB. A dense gain envelope
can convey intelligible content and should be treated as sensitive.

On the full [LJ copy][full] the measured LSD is 4.53 dB, MCD 15.08 and
pitch RMSE 214 cents. Aligned frame timing RMS is 24 ms but the separate
syllable comparison after recognition gives 1,297 ms. A recognition-based
timing score depends on which syllables survived. Replaying the stored
score with the same Rust engine produced byte-identical WAVs. The recording
is still different. On [Apollo][alog] the guided comparison goes from
10.67 to 5.60 dB, MCD 65.68 to 20.71 and pitch error 341 to 18 cents,
with 9.9% voicing disagreement and 1.387 waveform error. There is no
Apollo-specific preset.

## Are the solvers different?

[Single-threaded scalar Wasm][solvers] rendered one warped 1.5 s plan with
the same source, seed and 16 kHz rate. These are direct renders without
the copy tier's output filtering. Each matched column uses a separate fit
on that solver's output. Listen to the drafts to isolate the solver effect.

| Solver                         | Draft LSD | Matched LSD | Matched waveform error |
| ------------------------------ | --------: | ----------: | ---------------------: |
| [1D waveguide][one]            |     10.96 |        5.76 |                  1.361 |
| [2D finite differences][two]   |     10.62 |        5.65 |                  1.352 |
| [3D finite differences][three] |     10.12 |        5.52 |                  1.387 |

The solvers share glottal excitation, IPA timing and target areas. Changing
the propagation dimension reduced draft LSD by 0.84 dB here. The larger
change from fitting the response implicates the missing time-dependent
spectral detail. This experiment cannot apportion that error exactly
between the source, tract, radiation, room and microphone.

### Two separate measures of detail

At the old grid spacing, changing opening detail had [no effect][before].
The new integration samples smaller cubes, shares their contributions
between neighbouring centreline bins and averages incisor weights. It
caches sagittal projections and integrates the constant lateral factor
analytically outside the teeth. Nonlinear saturation still uses a mean
weight within each original sample. The packed solver layout is unchanged.

| Grid, stock female | Equivalent grid points per tract cell at 1 / 5 / 10 | Integrated opening volume, cm³ at 1 / 5 / 10 |
| ------------------ | --------------------------------------------------- | -------------------------------------------- |
| 0.5 cm             | 27 / 3,375 / 27,000                                 | 192.1944 / 192.5533 / 192.5497               |
| 0.4 cm             | 8 / 1,000 / 8,000                                   | 176.1600 / 176.6874 / 176.6774               |

[Geometry log][geometry]. These counts describe the uniform sampling grid
for centreline projection, including analytically integrated copies along x. Volume approaches
a stable value for a given grid, but the grids still disagree. The finest
integration is a numerical comparison, with no anatomical ground truth.
At 0.5 cm the fitted reader's 100 ms /a/ [pressure onset][pressure] changed
by 7.45% and 7.47% relative to the original sampling.

#### Precision at the teeth

Uniform midpoints [missed changes in slope][midpoint]. On the fitted reader
at 0.5 cm, going from five to ten samples per axis actually raised the mean
absolute error in the incisor weights from 0.000205 to 0.000303. Now each
interval is split at the slot edges and the ends of the taper. The weight
at a fixed depth is a product of two Gaussians outside the slot and is
constant inside it. This allows separate integration across the width and
height. Each smooth interval gets one five-point Gauss–Legendre rule at
detail 5, two half-interval rules at 10. The packing still stores one mean
per original sample.

The [reference calculation][oracle] uses a separate eight-point rule over
eight subdivisions of each smooth interval of the **whole voxel**. Repeating
it with four subdivisions changed the mean absolute value by less than
3 × 10⁻¹² for each grid. We compare the average of the packed weights
with this reference for every tract cell within reach of the taper.

| Head          |   Grid | Cells | Mean absolute error, original |    Detail 5 |    Detail 10 |
| ------------- | -----: | ----: | ----------------------------: | ----------: | -----------: |
| Stock female  | 0.5 cm |   336 |                      0.004765 | 4.23 × 10⁻⁷ |  3.97 × 10⁻⁹ |
| Stock female  | 0.4 cm |   586 |                      0.020722 | 6.46 × 10⁻⁸ | 2.22 × 10⁻¹⁰ |
| Fitted reader | 0.5 cm |   366 |                      0.014636 | 3.68 × 10⁻⁸ | 1.31 × 10⁻¹⁰ |
| Fitted reader | 0.4 cm |   574 |                      0.013136 | 4.72 × 10⁻⁶ |  5.09 × 10⁻⁸ |

[Results][precision]. Even the smallest reduction at detail 5 was over
2,785-fold. This measures integration error for one function in the model.
It cannot establish anatomical precision or speech quality. The short 3D
draft's spectral distance changed by less than 0.001 dB compared with
[the midpoint version][oldsolvers]. The [failing regression test][red]
and [passing test and Wasm replay][green] separate this numerical fix
from the perceptual question.

#### Pressure grid

The independent [dense probe][dense] actually increases pressure states.
Each run stops at 1,600 samples, rejects a silent output or JS fallback and
includes model setup in the elapsed time. Peak RSS is cumulative process
high water. Times are specific to this run.

| Cell width |  Cells |   Links | Elapsed for 0.1 s | Peak MiB |
| ---------- | -----: | ------: | ----------------: | -------: |
| 1 cm       |    598 |   1,376 |           0.106 s |      124 |
| 0.4 cm     |  7,658 |  20,495 |           0.750 s |      140 |
| 0.19 cm    | 67,371 | 191,046 |          13.411 s |      286 |

This is 112.7 times the pressure cells of the 1 cm case. The finer grid
also needs smaller time steps for stability. It works for offline probes.
Real-time operation at that density and 100-fold greater acoustic accuracy have
not been demonstrated. A useful physical check would use the measured
transfer functions of one known tract and assess convergence of resonances,
loss and directivity separately from text and excitation.

## Evidence needed for a claim of 99%

The issue does not specify a metric. LSD is log-spectral distance in dB
and MCD is mel-cepstral distance after alignment. Both discard information
that a waveform comparison preserves. Pitch RMSE uses jointly voiced frames.
A correlation near one on those frames does not measure overall similarity.

For a strict check we used the [relative L2 error](../../../experiments/issue-230-levels.mjs)
of the signals at a common rate up to 16 kHz, aligned at time zero and
zero-padded. No gain correction or time warp is used for this number. Taking
99% agreement to require error at most 0.01, even the held-out text result
of 1.293 misses the criterion. The issue might also mean perceived similarity.
That requires independent listeners and a defined test.

There is a fundamental ambiguity. The same words and speaker can yield
different pauses, inflections, breaths, microphone responses and starting
phases. Even one performance recorded with opposite microphone polarities
gives two valid signals x and −x. Their distance is twice the norm of x.
A text-only prediction within 1% of each would imply by the triangle
inequality that they differ by at most 2% of that norm. Reproducing an
arbitrary particular waveform therefore needs more information. A measured
magnitude response supplies part of it and still leaves phase unspecified.

For a perceptual target, freeze the head before drawing new sentences.
Compare loudness-matched stock, calibrated and real readings in random
order with screened listeners using the [existing evaluation](../../reports/state-of-the-art.md).
Score transcription, perceived speaker and naturalness separately and
publish uncertainty. For a waveform target, specify the performance and
capture chain, measure source phase and closure timing, then test residual
error on unseen recordings. Keep the multi-speaker gate closed until a
single speaker meets the chosen criterion. The existing [8 kHz report](../../reports/lowest-settings.md)
also tracks failures for real-speech copying in [issue 178](https://github.com/konard/voice-simulator/issues/178).
A passing regression check only protects previously certified cells.
On the [one-core copy run](https://github.com/konard/voice-simulator/actions/runs/52298820504)
mean pitch RMSE was 3.85 semitones against a ceiling of 1.5, timing error
189 ms against 30 and phoneme agreement 45.86% against a 90% target.
This is the default copy path without supplied words or gain matching.
The [CPU performance suite](https://github.com/konard/voice-simulator/actions/runs/52295459586)
passed its seven checks. The studio Rust renderer took 4.82 seconds per
second of speech in the tier benchmark. After splitting at the incisor
edges, [all seven checks passed again](https://github.com/konard/voice-simulator/actions/runs/52303554890)
and the same tier took 4.85 seconds per second. Both runs flagged differences
of more than 1.5× between estimated and measured JS costs for high, ultra,
studio and reference. The [timings](../../reports/engine-parity.md) and
[trend](../../reports/performance.md) use the measured values. We kept
the speed limits and the baseline unchanged.

### Listening study prepared for this comparison

The [trial definition](../../../examples/issue-230/listening.json) pairs the
three reader variants with stock speech on LJ001-0002, LJ025-0076 and
LJ001-0008. Only the last passage was outside both calibration sets.
The existing MUSHRA harness hides the recording among the conditions and
adds two low-pass anchors. A separate ABX trial pairs the first 1.5 seconds
of LJ037-0171 with the filtered copy. The four trials built without clipping
warnings. Chromium loaded all 24 audio files, including the volume check.
No participants were recruited and no responses were recorded. A single ABX
item and three passages cannot establish equivalence across arbitrary text.
See the [build and analysis commands](../../../examples/issue-230/README.md#prepare-a-blind-comparison).

## Research and engineering decisions

The [search record][research] preserves titles, years and identifiers from
OpenAlex searches on speech production and vocal tract acoustics. The most
useful comparisons were as follows.

- [Arai, Interspeech 2026](https://www.isca-archive.org/interspeech_2026/arai26_interspeech.html)
  describes physical models whose configuration can change during speech.
  The vowel onset isolates one configuration. The three-solver comparison
  keeps the same gestures so that changes in movement cannot masquerade as
  changes in propagation.
- [Reconstructing the Vocal Tract with Differentiable Acoustic Simulation](https://arxiv.org/abs/2609.36737)
  describes a non-convex inverse problem, frequency-domain computation,
  turbulence and a neural parameterization. Its architecture is incompatible
  with the [project rules](../../VISION.md). We used deterministic search on
  physical parameters and measured frequency responses instead. A frequency
  solver for stationary slices could make the parameter search cheaper.
- [Immersed boundary acoustics](https://doi.org/10.21437/interspeech.2024-2087)
  and [optimisation of acoustic output](https://doi.org/10.1051/aacus/2024054)
  are related directions for boundaries and inverse design. Here the
  integration stays within the existing finite-difference layout. It is an
  approximation of the opening geometry, without a new boundary solver.
- [WORLD](https://github.com/mmorise/World) separates estimates of pitch,
  aperiodicity and spectral envelope. Existing project FFT, pitch, MFCC,
  DTW and synthesis components support a controlled comparison without a
  second speech engine. Only the MP3 experiment uses system libsndfile.
  There is no recorded excitation, concatenation or neural inference.

## Regression checks and diagnostics

- [Public controls](../../../tests/measured-speech.test.js) check the pinned
  digests and measure new text. [Copy tests](../../../tests/copy-spectrum.test.js)
  remove the gain track for the control, verify JSON replay, silence, rate
  changes, malformed data and supplied labels.
- [Opening tests](../../../tests/opening-detail.test.js) distinguish the old
  and new integration and bound the number of subdivisions. The
  [engine test](../../../tests/engine-parity.test.js) compares JS and scalar
  Wasm with fallback disabled. To inspect model size, use the geometry
  and pressure probes. To inspect copying, pass a trace callback or run
  the CLI with `--verbose --json`. The library logs nothing by default.
- The [reproduction commands](../../../examples/issue-230/README.md) include
  score replay and the short solver runs. There was no UI change.

[ref]: ../../../dev/log/issues/230/pulls/231/data/known-reference.wav
[plain]: ../../../dev/log/issues/230/pulls/231/data/known-plain.wav
[matched]: ../../../dev/log/issues/230/pulls/231/data/known-matched.wav
[held]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076.wav
[new]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076-phones.wav
[issue]: ../../../dev/log/issues/230/pulls/231/data/issues-230.json
[events]: ../../../dev/log/issues/230/pulls/231/data/timeline-230.json
[history]: ../../../dev/log/issues/230/pulls/231/data/timeline-231.json
[apollo]: ../../../dev/log/issues/230/pulls/231/data/common_voice_en_23802082.mp3
[ahead]: ../../../dev/log/issues/230/pulls/231/data/Apollo-simulated.wav
[aphones]: ../../../dev/log/issues/230/pulls/231/data/Apollo-phones.wav
[aplain]: ../../../dev/log/issues/230/pulls/231/data/apollo-plain.wav
[amatch]: ../../../dev/log/issues/230/pulls/231/data/apollo-matched.wav
[fish]: ../../../dev/log/issues/230/pulls/231/data/common_voice_en_18399610.mp3
[male]: ../../../dev/log/issues/230/pulls/231/data/yellow-simulated.wav
[matches]: ../../../dev/log/issues/230/pulls/231/data/validated-matches.txt
[split]: ../../../dev/log/issues/230/pulls/231/data/speech.json
[trials]: ../../../dev/log/issues/230/pulls/231/data/tune.log
[static]: ../../../dev/log/issues/230/pulls/231/data/response.log
[phones]: ../../../dev/log/issues/230/pulls/231/data/phones.log
[balance]: ../../../dev/log/issues/230/pulls/231/data/balance.log
[speech]: ../../../dev/log/issues/230/pulls/231/data/speech.log
[known]: ../../../dev/log/issues/230/pulls/231/data/known.log
[blind]: ../../../dev/log/issues/230/pulls/231/data/copy.log
[full]: ../../../dev/log/issues/230/pulls/231/data/full.wav
[alog]: ../../../dev/log/issues/230/pulls/231/data/apollo-copy.log
[solvers]: ../../../dev/log/issues/230/pulls/231/data/solvers.log
[one]: ../../../dev/log/issues/230/pulls/231/data/waveguide-draft.wav
[two]: ../../../dev/log/issues/230/pulls/231/data/fdtd2d-draft.wav
[three]: ../../../dev/log/issues/230/pulls/231/data/fdtd3d-draft.wav
[before]: ../../../dev/log/issues/230/pulls/231/data/geometry-before.log
[geometry]: ../../../dev/log/issues/230/pulls/231/data/geometry.log
[pressure]: ../../../dev/log/issues/230/pulls/231/data/pressure.log
[dense]: ../../../dev/log/issues/230/pulls/231/data/dense.log
[research]: ../../../dev/log/issues/230/pulls/231/data/research.json
[index]: ../../../dev/log/issues/230/pulls/231/README.md
[cv]: https://huggingface.co/datasets/fsicoli/common_voice_22_0/blob/ae911de250fe9375d08e2daa2105b671d659d446/README.md#licensing-information
[lj]: https://keithito.com/LJ-Speech-Dataset/
[guide]: ../../COPY-SYNTHESIS.md
[table]: ../../../examples/issue-230/phones.json
[midpoint]: ../../../dev/log/issues/230/pulls/231/data/precision-midpoint.log
[oracle]: ../../../experiments/issue-230-precision.mjs
[precision]: ../../../dev/log/issues/230/pulls/231/data/precision.log
[oldsolvers]: ../../../dev/log/issues/230/pulls/231/data/solvers-midpoint.log
[red]: ../../../dev/log/issues/230/pulls/231/data/precision-before.log
[green]: ../../../dev/log/issues/230/pulls/231/data/precision-tests.log
[rows]: ../../../dev/log/issues/230/pulls/231/data/bookbot.json
[expression]: ../../../dev/log/issues/230/pulls/231/data/expression.log
[rejected]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076-expression.wav
[bookbot]: ../../../dev/log/issues/230/pulls/231/data/bookbot-comparison.log
[modern]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002.wav
[mstock]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-stock.wav
[mreader]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-reader.wav
[mplain]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-plain.wav
[mmatch]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-matched.wav
[rescode]: ../../../examples/issue-230/resonances.mjs
[norms]: ../../../src/articulation/vowel-norms.js
[ressweep]: ../../../dev/log/issues/230/pulls/231/data/resonances-sweep.log
[reslog]: ../../../dev/log/issues/230/pulls/231/data/resonances.log
[restrain]: ../../../dev/log/issues/230/pulls/231/data/LJ037-0171-resonances.wav
[resheld]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076-resonances.wav
[resmodern]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-resonances.wav
[resapollo]: ../../../dev/log/issues/230/pulls/231/data/Apollo-resonances.wav
[heldrows]: ../../../dev/log/issues/230/pulls/231/data/bookbot-held.json
[contour]: ../../../dev/log/issues/230/pulls/231/data/contour.log
[sweeppitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-sweep.log
[firstpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-first.log
[fitpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-fit.log
[pitchscores]: ../../../dev/log/issues/230/pulls/231/data/phrase-measured.log
[fetchpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-fetch.log
[heldpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-held.log
[bandfit]: ../../../dev/log/issues/230/pulls/231/data/refit.log
[refitheld]: ../../../dev/log/issues/230/pulls/231/data/refit-held.log
[pstock]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-stock.wav
[preader]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-reader.wav
[pres]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-resonances.wav
[ppitch]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-phrasing.wav
[prefit]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-refit.wav
[psource]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008.wav
[papollo]: ../../../dev/log/issues/230/pulls/231/data/Apollo-refit.wav
[refitscores]: ../../../dev/log/issues/230/pulls/231/data/refit-measured.log
