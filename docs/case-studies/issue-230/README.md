# Why more 3D detail alone does not reproduce a voice

[Issue 230](https://github.com/konard/voice-simulator/issues/230) · [Pull request 231](https://github.com/konard/voice-simulator/pull/231) · [Recordings and run logs](../../../dev/log/issues/230/pulls/231/README.md) · [Run the example](../../../examples/issue-230/README.md)

**Latest comparison** · [Listen to the fitted words, wind test and new passage](paths.md)
or [check the review requirements](requirements.md). The later measurements
separate reconstruction of a particular performance from speaking new text.
The earlier experiments below retain their original inputs and results.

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

The [follow-up][request] prompted a second listening pass. Start with
[the guided 3D word][wet4] and [Apollo after 16 rounds][wetapollo], or
open the [word comparison](../../../examples/issue-230/compare.html) in
a checkout. Those guided renders use the reference. For text alone, hear
[the same reader with pressure, changing resonances and room reflections][lastlayer].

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
- At 14:41 the author [requested more voices and a layered physical
  comparison][request]. The update by 14:46 specified offline rendering,
  detailed word annotations and repeated examples.
- By 14:53 four more recordings had passed catalogue and byte checks.
  From 14:53 to 15:05 we isolated the fold model, feedback, pressure,
  timing, evolving spectral response and microphone distance.
- By 15:14 we had listened across the 16 recordings, marked every word,
  aligned the analysis clocks and rendered all texts with the same reader.
- From 15:15 to 15:20 we tested both readings of “book” on four solvers or
  resolutions and measured successive passes of offline refinement.
- By 15:23 the word player and five blinded trials had been checked in
  Chromium. By 15:26 the transfer and repeated text-only tests were complete.
- At 15:31 CodeQL flagged paths built from a selector in the example.
  By 15:38 the replacement used the bundled index and passed review.
  From 15:38 to 15:42 we separated fixed delay from timing drift on
  both words, then alternated timing and spectral adjustments.
- At 16:11 we measured repeated words across the ten LJ passages and
  built two separate listening tests of the text-only reader.
- At 17:16 the reviewer requested downloadable proof, background separation
  and a fresh-text check. The [requirements](requirements.md) include the
  20:33 edit. At 20:36 the PR returned to draft. Between 20:42 and 20:49
  we tested phase correction and acquired a ninth Bookbot passage. We
  then tested wind suppression, constrained transcript timing and checked
  the [updated comparison](paths.md) on desktop and mobile.
- At 23:19 we synthesized three further Bookbot texts with two fixed
  readers. At 23:20 we fetched the recordings. We listened to the words,
  added their boundaries to the player, and ran the same guided fits and
  wind test on these [three passages](paths.md#the-third-reading-of-book).

| Request                                                           | Cause or constraint                                                                                                                 | Evidence and disposition                                                                                                                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find redistributable examples and explain Mozilla access          | The listening page presents a task. A sentence can have many recordings.                                                            | Both sentences, matching public takes and retrieval instructions are below. The exact listening events cannot be identified from the words.                                     |
| Investigate Bookbot and focus on one speaker first                | Aggregate scores mix vocal anatomy, recording conditions and words.                                                                 | Fourteen LJ excerpts. One sets the head and first table. Six set the phrase controls and second table. Three test the fixed readers on fresh text.                              |
| Isolate a small example, iterate and listen                       | A complete rendering changes excitation, timing and filtering together.                                                             | Short score ablation, separate vowel onset and six fixed-gesture renders. Audio, scripts, gains and measurements are archived.                                                  |
| Increase 3D detail by roughly 100 to 1,000 times and run on CPU   | The old opening model sampled a curved boundary sparsely. A finer propagation grid is also more expensive per second.               | 125× and 1,000× opening quadrature and a separate 113× pressure-cell probe ran on CPU. Mean weight error near the teeth fell over 1,000×. Overall physical accuracy is unknown. |
| Approach real speech on any text and reconstruct it perfectly     | A transcript omits the performance and recording conditions. Phase and detailed excitation remain different even for a guided copy. | Six [guided fits](paths.md) reach 1% waveform error. Text-only prediction misses it. Perception needs blind listeners.                                                          |
| Add presets for different people only after one is solved         | The first reader still misses the goal.                                                                                             | One portable example voice and no expansion of the speaker list. Require independent sentences and listening evidence before adding people.                                     |
| Check current research, reusable libraries and related projects   | Many inverse models depend on unavailable geometry or a neural estimator.                                                           | The research review below separates usable signal processing from incompatible methods. No reproducible defect in another project was found.                                    |
| Capture logs, diagnostics and cover affected paths                | A final waveform alone cannot distinguish timing, excitation, filtering and solver errors.                                          | Public data and run records are [indexed here][index]. The CLI, score, JS renderer, worker cache and Rust model builder share the controls. A trace callback is opt-in.         |
| Compare a few female, male and child examples in the browser      | Rotating tasks, account requirements and inconsistent file formats make comparisons hard to repeat.                                 | Four sources, adult and child clips, local playback, direct downloads and per-file licence evidence.                                                                            |
| Annotate 10–20 examples, every word and phrase, including repeats | A global score can hide short errors and phase drift.                                                                               | 20 recordings, 482 word spans, 95 listening intervals, paired 10 ms tracks and a repeat selector. Boundaries are estimates.                                                     |
| Rethink physical layers and perfect a single offline word         | A pressure grid cannot supply unknown gestures. An averaged response loses detail.                                                  | Coupling, breath, room, repeated filtering and transfer experiments below. The two guided words are closer spectrally. Perfect fidelity remains open.                           |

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
the text digest for nine rows, including the [fresh passage](../../../dev/log/issues/230/pulls/231/data/bookbot-fresh.json). The three manifests record the digest of each WAV.
For [three additional passages](../../../examples/issue-230/text-reader.md#narration-on-unseen-passages)
the [archive](../../../dev/log/issues/230/pulls/231/data/narration.tar.gz)
includes the Bookbot row indices, transcripts, hashes and download order.

## Listen to the same word across recordings

Open the [comparison page](../../../examples/issue-230/compare.html) from
a checkout. It starts at “book”. Switch occurrences to jump between
recordings. The two players keep their own clock so a long natural vowel
can be compared with a short planned one. The [guide](../../../examples/issue-230/README.md)
covers downloads, regeneration and listening without a server.

I checked the four catalogues named in the [follow-up][request]. The
generic home page links in the comment do not identify files. The following
individual pages give a more reproducible starting point.

| Source and control                                                          | Where to listen or save                                                                                                                                                                       | What to listen for                                                                                                                                                |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Common Voice 22, female and male labels                                     | [Apollo][apollo] and [yellow fish][fish] from the public mirror above                                                                                                                         | The long gap before the boilerplate phrase and the shorter fish sentence. The listen page rotates tasks. Check the terms of a particular release before copying.  |
| LJ Speech, one female reader                                                | [Bookbot viewer](https://huggingface.co/datasets/bookbot/ljspeech_phonemes/viewer/default/train). Play rows 1 and 7 counting from zero or save [modern][modernclip] and [surpassed][psource]. | Short clean examples with different stress. The block book passages provide repeated words.                                                                       |
| LibriVox, Alice Elizabeth Still                                             | [Aesop, volume 1](https://librivox.org/aesops-fables-volume-1-fables-1-25/), section 22. Play or save [the chapter][wind].                                                                    | The North Wind and the Sun, including credits and repeated names. The [public-domain statement](https://librivox.org/pages/public-domain/) explains the US scope. |
| Male, [qubodup](https://freesound.org/people/qubodup/sounds/855590/)        | [Time check][countdown], 1.725 s                                                                                                                                                              | Quick connected American English. The source page describes a 48 kHz mono FLAC. The generic WAV example was unspecified.                                          |
| Boy, [elaineaeris](https://freesound.org/people/elaineaeris/sounds/573225/) | [Counting][numbers], 10.875 s                                                                                                                                                                 | A four-year-old counting from one to ten. Large gaps make the consonants easier to isolate.                                                                       |
| Girl, [Anzbot](https://freesound.org/people/Anzbot/sounds/564396/)          | [“It's gone”][gone], 3.429 s                                                                                                                                                                  | An eight-year-old repeats the words with more emphasis. Start quietly.                                                                                            |

Each Freesound page has an individual **Creative Commons 0** badge.
Use its waveform to preview or download the original when signed in.
The archived files are the public high-quality MP3 previews. Speaker
descriptions and ages come from the source pages. No age was inferred
from pitch. The [catalogue checks][catalog] include peak and RMS. The
counting clip measured −31.8 dBFS RMS, versus −19.4 for “gone”. These are
reference speakers. All 20 text-only comparison renders use the same LJ reader.

### What the annotations measure

I listened to the files and then to short cuts with gaps, and adjusted
[the boundaries](../../../examples/issue-230/boundaries.txt) against the
waveforms and 20 ms energy readings. The numbers are centiseconds from
the start of the untrimmed decoded file. Each line is one listening interval.
The longest file includes all the introductory and closing speech. Punctuation
guides phrasing and numerals are written as heard. Some intervals consist
of one word. The marks are estimates, particularly where sounds overlap in
connected speech. The IPA represents what the model planned.

The [builder](../../../experiments/issue-230-annotate.mjs) renders the words
in order from text, in groups of at most 30 for the long chapter. It never
uses the marked durations to speak. It then compares the saved PCM against
each marked interval at 16 kHz. The [index][ann] covers **482 words and 95
intervals**. Each word and interval has start and end in ms on both clocks,
RMS and peak in dBFS, voiced fraction, median pitch, first three estimated
formants, spectral centroid and the two spectral distances. Medians use
valid frames only, taking the upper middle value for even counts. Null
means missing. Short, loud or high-pitched sounds can mislead the pitch
tracker and LPC peak picker.

The [compressed tracks][tracks] give 19,895 reference frames and separate
simulation frames. Row zero starts at the file origin. The hop is 10 ms.
Windows start there for RMS (10 ms), centroid (25 ms), LPC (30 ms) and
YIN (40 ms). They can cross the word boundary. The pitch analysis uses
10 kHz so that the hop is exactly 100 samples. Rounding to 110 samples at
11,025 Hz would accumulate about 185 ms of drift across the fable. The
separate regression metrics retain the project's usual analysis settings.

| Word and file    | Recorded interval, s | Model interval, s | Recorded / model pitch, Hz | Recorded / model RMS, dBFS | LSD, dB |   MCD |
| ---------------- | -------------------- | ----------------- | -------------------------- | -------------------------- | ------: | ----: |
| book, LJ001-0004 | 4.600–5.060          | 4.603–4.886       | 234 / 204                  | −20.1 / −27.9              |    9.19 | 36.03 |
| book, LJ001-0007 | 0.720–1.100          | 0.661–0.920       | 205 / 240                  | −19.3 / −26.3              |    7.90 | 38.52 |
| book, LJ001-0102 | 0.890–1.120          | 0.908–1.167       | 290 / 227                  | −19.8 / −27.4              |    8.62 | 47.67 |
| gone, 564396     | 1.110–1.990          | 0.335–0.668       | 394 / 208                  | −19.2 / −18.6              |   10.29 | 82.61 |
| gone!, 564396    | 2.570–3.400          | 1.308–1.641       | 353 / 195                  | −17.6 / −18.2              |   13.23 | 95.10 |

The first “book” is longer and higher than the second. The model reversed
the pitch ordering. The third [“book”](paths.md#the-third-reading-of-book)
was the shortest and highest. Its narrated render runs from 0.937 to
1.198 s. The table uses the baseline clock. The second “gone” reached −1.2 dBFS peak and had a
1,252 Hz centroid, up from 723 Hz. Only 19% of its frames gave a pitch,
so the median alone misses most of the emphatic sound.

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

### Separating the lungs, vocal folds, tract and room

The [source experiment][sources] holds the words and filters fixed. It
varies the Liljencrants–Fant source, the two-mass fold model, pressure
feedback from the tract and the subglottal tract, and the control block
size. On “in being comparatively modern”, adding both feedback paths
increased LSD from 9.66 to 11.02 dB and pitch error from 375 to 486 cents.
On LJ037-0171 pitch improved from 452 to 429 cents while LSD went from
9.41 to 10.13 dB. I found the [coupled version][coupled] harder to follow.
Physical coupling alone leaves the driving gestures and tissue parameters
underdetermined. The offline comparison keeps the coupled path available.

The [next experiment][breath] adds a decaying pressure envelope and effort
around stressed vowel nuclei. It uses the planner's pressure-to-level law,
increases breath at phrase ends and leaves fully closed sources silent.
It also tests a [room](../../../src/acoustics/room.js) with early reflections
and a decaying tail at microphone distances of 15, 30 and 50 cm. The
[30 cm version][studio] softened the gaps. The short example reached
9.00 dB LSD but MCD went from 44.01 to 44.87. Retiming groups of consonants
and vowels using 479 measured phone alignments gave small factors
(0.93–1.04). We kept the original planned durations.

For `--layers` we kept the fitted pitch, used a weaker vowel correction
(0.25) and replaced the fixed response per phone with a
[three-stage response](../../../examples/issue-230/envelope.mjs). The
[fit](../../../experiments/issue-230-envelope.mjs) aligns the same six
calibration readings by dynamic time warping of mel-frequency cepstra.
It averages levels in 65 triangular bands spaced 125 Hz apart for the
beginning, middle and end of each of 35 IPA bases. Four observations at
the phone mean regularize each stage. There is no stored phrase trajectory.
At synthesis time the model measures its own band levels and applies
80% of the difference, with a 24 ms transition, a 3 dB tilt by 4 kHz and
a ±28 dB limit. The studio microphone is 20 cm away and the room tail is
250 ms. These are design choices. We have no measurement of the original
room, tissue properties or pressure.

| Mean on LJ001-0005 through 0008    | LSD, dB |   MCD | F0 RMSE, cents | Voicing mismatch | Relative error |
| ---------------------------------- | ------: | ----: | -------------: | ---------------: | -------------: |
| Earlier response                   |    9.97 | 46.73 |            499 |            20.3% |          1.192 |
| [Layers with wider pitch][wider]   |    9.55 | 43.70 |            560 |            21.9% |          1.134 |
| [Layers with fitted pitch][layers] |    9.45 | 43.73 |            496 |            21.2% |          1.134 |

I heard more separation in [the last sentence][lastlayer], but the voice
still buzzed. The wider contour worsened pitch on all four passages.
The settings were revised after seeing these scores. The four sentences
are outside the fits but no longer a fresh test set. With fitted pitch,
both spectral distances improved on all four. Pitch worsened on two and
on [Apollo][aplayer] (250 to 307 cents). Further [passes][repeat] against
the pooled envelopes damaged pitch. Eight passes on the short modern
clip lowered LSD from 9.15 to 8.95 dB but raised pitch error from 375 to
1,017 cents. The text example uses one pass.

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

## How close can one offline word get?

I used two occurrences of /bʊk/ and held the gesture plan fixed across
solvers within each take. The [experiment][word] derives the timing, pitch
and level from that take, then runs the scalar Rust/Wasm engine without
fallback. On the first occurrence the waveguide took 9 ms. Three grids
at 1, 0.5 and 0.19 cm took 185 ms, 1.57 s and 63.93 s. They used 598,
4,062 and 67,371 pressure cells respectively. The dense case peaked at
about 306 MiB for the process. The same dense grid took 54.44 s for the
second word. These times include model setup and exclude filtering.
The 1 cm dry render had lower LSD than the dense one on both takes.

I heard a short, rounded tone in the [first dense render][dry4]. The
release was hard to hear. Reapplying the [band adjustment][filter] to the
residual after overlap-add restored more of the vowel motion and the
final consonant. The [refinement][refined] starts from the saved 16-bit
dry simulations, so round two can differ from two passes in memory.
Each round derives bounded, whole-dB gains without taking recorded phase
or replacing the simulated source. With a silent source every round is
silent. With a strong source this dense sequence of gains can communicate
the speaker's delivery. It is a form of recording-guided resynthesis and
cannot measure the independent accuracy of the physical model.

| Take                                             | LSD, dB |   MCD | F0 RMSE, cents | Relative error |
| ------------------------------------------------ | ------: | ----: | -------------: | -------------: |
| [Final word, 3D dry][dry4]                       |    9.22 | 62.16 |            111 |           1.25 |
| [Final word, 64 rounds][wet4]                    |    2.38 |  3.99 |              5 |           1.57 |
| [Inside phrase, 3D dry][dry7]                    |    9.04 | 64.98 |            174 |           1.00 |
| [Inside phrase, 64 rounds][wet7]                 |    2.38 |  4.94 |              9 |           0.85 |
| [First 1.5 s of LJ037-0171, 16 rounds][wetknown] |    3.28 |  4.91 |             10 |           1.44 |
| [Modern, 16 rounds][wetmodern]                   |    2.72 |  4.59 |            153 |           1.54 |
| [Apollo, 16 rounds][wetapollo]                   |    3.06 |  5.54 |            124 |           1.55 |

The 64-round waveguide also reached 2.37 and 2.39 dB. On the first
word its pitch RMSE was 339 cents. The very different errors despite
similar spectra make it risky to rank the solvers by a single measure.
I could hear the Apollo sentence clearly after 16 rounds. It sounded
considerably closer to the speaker, with a slightly diffuse attack.
Its pitch error increased relative to one guided pass. Both readings
of “book” still miss the waveform criterion.

### How much of the remaining error comes from timing?

At 250 Hz, a 2 ms shift can reverse the sign of a sinusoid. We tested
[fixed and variable arrival times][delay] separately from the gain
adjustment. Delaying the first guided 3D word by 12 samples (0.75 ms)
reduced relative waveform error from 1.568 to 0.943. The best fixed
delay on the second word was zero. A single change of time origin
cannot explain both results.

The [offline experiment](../../../examples/issue-230/delay.mjs) searches
over integer delays up to 4 ms in either direction at 10 ms intervals.
It minimizes squared error with dynamic programming. A delay can change
by at most eight samples between neighboring points, so the simulated
clock can run up to 5% faster or slower on the first adjustment. Linear
interpolation supplies the intermediate samples. With one such adjustment
after 64 rounds, error reached 0.755 and 0.661, but spectral distance
rose to 3.55 and 3.45 dB. The interpolation alters the spectrum too.

We tried inserting one timing change after 1, 8, 32 or 48 rounds, then
multiple changes between groups of 4, 8 or 16 rounds. Each schedule
kept **64 gain fits**. After the first timing adjustment, each further
one allowed up to 1.25% local speed change. These bounds apply per
adjustment and the shifts accumulate. We selected groups of eight
after inspecting both words. This improved all four numbers on both
takes with seven timing changes.

| Word with timing adjustment | LSD, dB |  MCD | F0 RMSE, cents | Relative error |
| --------------------------- | ------: | ---: | -------------: | -------------: |
| [End of sentence][timed4]   |    2.29 | 3.64 |           2.80 |          0.688 |
| [Inside phrase][timed7]     |    2.30 | 4.65 |           5.42 |          0.653 |

The output is still derived from the simulated samples. A silent source
stays silent. The fitted delays carry information about the target's
phase. They are specific to the recording, with no direct measurement
of the folds, tract or microphone. The improvement establishes a timing
contribution. It cannot establish vocal realism. Both results are
far from 0.01. The error calculation itself still uses time zero.

### Does the same gesture work in another position?

A [second experiment][transfer] uses only the first reading to derive
three pitch controls (220, 252, 233 Hz), phone edges (0, 110, 300, 460 ms)
and nine averaged responses, three per sound. The 3D renders above used
the target take. Here we generate a fresh waveguide source and finish
every render before loading the second take for comparison. Both
occurrences had already been heard. This is a transfer check, with no
claim of blind selection.

On the second take, the [isolated reader][wordreader] scored 7.78 dB LSD,
37.83 MCD and 438 cents. With [eight rounds][wordstages] of the three-stage
controls the same metrics reached 7.11 dB, 33.31 and 283 cents. At 16
rounds MCD and pitch began to worsen. I heard a more distinct vowel,
but the held ending sounded too long. The second word is 80 ms shorter
and leads directly into “printed”. The first ends the sentence. Relative
error rose from 1.07 to 1.31. A single fixed gesture does not capture
those differences. A stronger physical test would measure glottal
closure, lip release, tongue motion and the microphone response during
both readings. Those data are absent from these audio-only sources.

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

How large is this ambiguity in the actual recordings? Take two real
waveforms x and y, aligned at their annotated starts and padded with zeros.
A single prediction p with relative error at most e on **both** must
satisfy `‖x − y‖ ≤ ‖x − p‖ + ‖p − y‖ ≤ e (‖x‖ + ‖y‖)`. The smallest
possible e is exactly `‖x − y‖ / (‖x‖ + ‖y‖)`. A point on the line between
them dividing the distance in proportion to the two norms attains it.

The [repetitions experiment](../../../experiments/issue-230-repetitions.mjs)
found 20 repeated words across the ten LJ recordings. Among [264 pairs](../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L197-L473)
the minimum of this error was 0.586, the median 0.738 and the maximum
0.921. These pairs share takes and 171 involve “the”. They are descriptive
examples. The bound for “book” was 0.715. The isolated reader actually
scored 1.051 and 1.065. A repeated three-word sequence within the same
recording, “the invention of” in LJ001-0005, gave a bound of 0.676.

The calculation applies only to one common output for an isolated input.
The full sentences give different context. The last two columns of the
log compare each take to the corresponding part of its own sentence
render. Different outputs can beat the common bound. The hand-marked
boundaries, level and phase affect the numbers. They cannot measure
whether a voice sounds human.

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
four reader variants with stock speech on LJ001-0002, LJ025-0076 and
LJ001-0008. Only the last passage was outside both calibration sets.
The existing MUSHRA harness hides the recording among the conditions and
adds two low-pass anchors. Two ABX trials pair the first 1.5 seconds
of LJ037-0171 with the original filtered copy and the 16-round version.
Chromium loaded all 29 audio files, including the volume check.
No participants were recruited and no responses were recorded. Two ABX
trials and three passages cannot establish equivalence across arbitrary text.
See the [build and analysis commands](../../../examples/issue-230/README.md#prepare-a-blind-comparison).

For a separate test of the text-only reader, [two local studies](../../../examples/issue-230/README.md#compare-the-text-only-reader-with-ten-recordings)
pair the same ten complete recordings with the ten renders in the word
player. The ABX study tests discrimination. The rating study tests
naturalness with a hidden reference and two filtered anchors. Both apply
the [public evaluation criteria](../../reports/state-of-the-art.md#part-b-listening-tests)
to the layered reader. These are separate from the published studio tests.
The [build and browser log](../../../dev/log/issues/230/pulls/231/data/study-checks.log#L1296-L1426)
records 62 WAV files across the two folders including volume checks.
There are zero screened pilot or main listeners. Neither test has a verdict.
Six passages helped calibrate the voice and the other four were heard
during development. Even a positive result on this set would still need
a test on fresh sentences.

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
  score replay and the short solver runs. The [annotation tests](../../../tests/speech-annotations.test.js)
  check every span and both offline examples. In Chromium, a static
  server that ignored HTTP Range returned to time zero when seeking.
  The example now loads a seekable blob over HTTP and uses native audio
  URLs on disk. The [browser log][browser] shows both runs, including the
  stop times for the selected word. The main app is unchanged.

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
[trials]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L1-L33
[static]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L46-L56
[phones]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L57-L62
[balance]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L89-L95
[speech]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L34-L45
[known]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L7-L12
[blind]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L13-L18
[full]: ../../../dev/log/issues/230/pulls/231/data/full.wav
[alog]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L1-L6
[solvers]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L123-L129
[one]: ../../../dev/log/issues/230/pulls/231/data/waveguide-draft.wav
[two]: ../../../dev/log/issues/230/pulls/231/data/fdtd2d-draft.wav
[three]: ../../../dev/log/issues/230/pulls/231/data/fdtd3d-draft.wav
[before]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L1-L7
[geometry]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L8-L14
[pressure]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L40-L43
[dense]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L32-L35
[research]: ../../../dev/log/issues/230/pulls/231/data/research.json
[index]: ../../../dev/log/issues/230/pulls/231/README.md
[cv]: https://huggingface.co/datasets/fsicoli/common_voice_22_0/blob/ae911de250fe9375d08e2daa2105b671d659d446/README.md#licensing-information
[lj]: https://keithito.com/LJ-Speech-Dataset/
[guide]: ../../COPY-SYNTHESIS.md
[table]: ../../../examples/issue-230/phones.json
[midpoint]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L44-L56
[oracle]: ../../../experiments/issue-230-precision.mjs
[precision]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L86-L98
[oldsolvers]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L130-L136
[red]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L57-L85
[green]: ../../../dev/log/issues/230/pulls/231/data/tract-trials.log#L99-L122
[rows]: ../../../dev/log/issues/230/pulls/231/data/bookbot.json
[expression]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L63-L88
[rejected]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076-expression.wav
[bookbot]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L123-L143
[modern]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002.wav
[mstock]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-stock.wav
[mreader]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-reader.wav
[mplain]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-plain.wav
[mmatch]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-matched.wav
[rescode]: ../../../examples/issue-230/resonances.mjs
[norms]: ../../../src/articulation/vowel-norms.js
[ressweep]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L96-L107
[reslog]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L108-L122
[restrain]: ../../../dev/log/issues/230/pulls/231/data/LJ037-0171-resonances.wav
[resheld]: ../../../dev/log/issues/230/pulls/231/data/LJ025-0076-resonances.wav
[resmodern]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-resonances.wav
[resapollo]: ../../../dev/log/issues/230/pulls/231/data/Apollo-resonances.wav
[heldrows]: ../../../dev/log/issues/230/pulls/231/data/bookbot-held.json
[contour]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L157-L163
[sweeppitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L30-L39
[firstpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L14-L21
[fitpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L12-L13
[pitchscores]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L22-L29
[fetchpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L1-L11
[heldpitch]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L40-L60
[bandfit]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L61-L96
[refitheld]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L97-L122
[pstock]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-stock.wav
[preader]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-reader.wav
[pres]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-resonances.wav
[ppitch]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-phrasing.wav
[prefit]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-refit.wav
[psource]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008.wav
[papollo]: ../../../dev/log/issues/230/pulls/231/data/Apollo-refit.wav
[refitscores]: ../../../dev/log/issues/230/pulls/231/data/phrase-trials.log#L123-L130
[request]: https://github.com/konard/voice-simulator/pull/231#issuecomment-8153871344
[modernclip]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002.wav
[wind]: ../../../dev/log/issues/230/pulls/231/data/fables_01_22_aesop_64kb.mp3
[countdown]: ../../../dev/log/issues/230/pulls/231/data/freesound-855590.mp3
[numbers]: ../../../dev/log/issues/230/pulls/231/data/freesound-573225.mp3
[gone]: ../../../dev/log/issues/230/pulls/231/data/freesound-564396.mp3
[catalog]: ../../../dev/log/issues/230/pulls/231/data/voice-trials.log#L177-L192
[ann]: ../../../dev/log/issues/230/pulls/231/data/annotations/annotations.js
[tracks]: ../../../dev/log/issues/230/pulls/231/data/annotations
[sources]: ../../../dev/log/issues/230/pulls/231/data/layer-trials.log#L1-L15
[coupled]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-coupled.wav
[breath]: ../../../dev/log/issues/230/pulls/231/data/layer-trials.log#L31-L47
[studio]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-studio.wav
[wider]: ../../../dev/log/issues/230/pulls/231/data/layer-trials.log#L169-L179
[layers]: ../../../dev/log/issues/230/pulls/231/data/layer-trials.log#L180-L194
[lastlayer]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0008-fitted.wav
[aplayer]: ../../../dev/log/issues/230/pulls/231/data/Apollo-fitted.wav
[repeat]: ../../../dev/log/issues/230/pulls/231/data/layer-trials.log#L95-L105
[word]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L38-L62
[refined]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L63-L99
[dry4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-0.wav
[wet4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-refine-64.wav
[dry7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-0.wav
[wet7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-refine-64.wav
[wetknown]: ../../../dev/log/issues/230/pulls/231/data/known-refine-16.wav
[wetmodern]: ../../../dev/log/issues/230/pulls/231/data/modern-refine-16.wav
[wetapollo]: ../../../dev/log/issues/230/pulls/231/data/apollo-refine-16.wav
[transfer]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L100-L116
[wordreader]: ../../../dev/log/issues/230/pulls/231/data/book-reader.wav
[wordstages]: ../../../dev/log/issues/230/pulls/231/data/book-stages8.wav
[browser]: ../../../dev/log/issues/230/pulls/231/data/study-checks.log#L29-L268
[filter]: ../../../examples/issue-230/refine.mjs
[delay]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L117-L143
[timed4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-timed.wav
[timed7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-timed.wav
