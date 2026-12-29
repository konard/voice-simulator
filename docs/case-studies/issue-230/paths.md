# How close is a recording-guided simulation?

[Issue 230](https://github.com/konard/voice-simulator/issues/230) · [PR 231](https://github.com/konard/voice-simulator/pull/231) · [Requirements](requirements.md) · [Earlier experiments](README.md) · [Reproduce](../../../examples/issue-230/README.md#reconstruct-a-recording)

Start with [a real “book”][a], the [pressure simulation][b] and the
[reconstruction][c]. I hear the vowel and final release clearly in the
reconstruction. The dry voice sounds different. The filter has enough
information to convey the performance itself. Try the [new passage from
text alone][newtext] before listening to the [guided version][newfit].

## What the numbers measure

The [review](https://github.com/konard/voice-simulator/pull/231#issuecomment-8158213132)
asks for 95%, ideally 99%, agreement on voice alone. It specifies no
metric. I used the earlier study's strict relative error, the Euclidean
norm of the difference divided by the norm of the reference. Start at
sample zero, resample both to 16 kHz, zero-pad the shorter signal and
compare the PCM downloads without a level adjustment, trimming, delay
search or time warp. Error below 5% or 1% meets the corresponding
**waveform** threshold under this convention. The aligned spectral
and pitch metrics in [the log][log] are separate diagnostics.

| Take                            | Reference              | Dry simulation    | Fitted simulation | Dry error | Fitted error |
| ------------------------------- | ---------------------- | ----------------- | ----------------- | --------: | -----------: |
| “book” at the end               | [460 ms][a]            | [3D][b]           | [Listen][c]       |   124.54% |       0.271% |
| “book” mid-phrase               | [380 ms][d]            | [3D][e]           | [Listen][f]       |   100.43% |       0.213% |
| “The examination and test”      | [1.5 s][exam]          | [Waveguide][edry] | [Listen][efit]    |   145.03% |       0.879% |
| “In being comparatively modern” | [LJ001-0002][modern]   | [Waveguide][mdry] | [Listen][mfit]    |   153.34% |       0.390% |
| Apollo                          | [Common Voice][apollo] | [Waveguide][adry] | [Listen][afit]    |   156.28% |       0.328% |
| “Printing, then…”               | [LJ001-0009][new]      | [Waveguide][ndry] | [Listen][newfit]  |   143.23% |       0.592% |
| Yellow fish with wind           | [Common Voice][yellow] | [Waveguide][ydry] | [Listen][yfit]    |   125.42% |       1.518% |

These comparisons include all sound in the reference. The first five
use archived dry inputs to isolate the filter change. The last two use
the current CLI and verify byte-identical replay with only the saved
score and the same engine. All the dry simulations in this table
already have cues from the recording. They differ from the text-only
reader. The two 3D runs use [67,371 pressure cells on CPU](README.md#pressure-grid).
The word crops include the natural edges of adjacent sounds.

## Can a tube reproduce a word without a fitted output response?

The reversed-source result below led me to remove the output response
entirely in a second experiment. Listen to the two readings of “book”
([first][tube4], [second][tube7]) and [“Printing, then…”][tube9].
I heard the small sound from the preceding word at the cuts and a clear
release. In the long take I heard the pause after “purpose” and the
emphasis on “art” in both versions.

The [tube example](../../../examples/issue-230/tube.mjs) uses the project's
linear prediction analysis to estimate 15 reflection coefficients every
10 ms from 30 ms of pre-emphasized speech. It interpolates them over time.
At 16 kHz, a pulse drives a source with a fixed pole at 0.95. A lattice
scatters the forward and returning waves at each junction. The wave
leaving the last stage goes straight to the output. This is a reduced
one-dimensional model. The pressure-grid experiment above is separate.

The inverse of that renderer gives one linear constraint for each pulse
that we omit. Within groups of six samples, a banded Cholesky factor
lets us try omitting each pulse and keep the omission with the lowest
incremental squared error. We enforce a maximum pulse count, then omit
more while the incremental error norm is at most 0.016 times the clip
RMS. Back substitution gives the closest waveform for the chosen
positions. The stored controls contain pulse positions, signed strengths
and reflections. The renderer has no access to that waveform.

I chose four pulses per six samples as the cap for the downloads. The
two words used 2,271 pulses for 7,360 samples and 2,199 for 6,080.
For a control I set all reflections to zero and **refitted** the pulses
under the same cap, keeping the source pole. The straight tube used
more pulses yet missed 5% on every passage. I also tried allowing five
pulses after seeing the four-pulse results.

| Maximum pulses per six samples | Final “book” | Mid-phrase “book” | Mean over 11 full passages | Worst passage | Under 1% |
| ------------------------------ | -----------: | ----------------: | -------------------------: | ------------: | -------: |
| Four, estimated reflections    |       0.626% |            0.677% |                     1.102% |        1.461% |     4/11 |
| Four, straight tube            |       6.546% |            6.373% |                     9.607% |       11.876% |     0/11 |
| Five, estimated reflections    |       0.511% |            0.518% |                     0.627% |        0.742% |    11/11 |
| Five, straight tube            |       3.396% |            3.114% |                     5.024% |        6.661% |     0/11 |

The [60 renders][tubelog] include the two 20 dB mixtures described below.
Using the same background reduction before fitting the four-pulse tube,
error **during speech** was 2.265% and 2.112% against the pre-mix recordings.
Each score reproduced the same PCM after JSON serialization. See the
[reproduction steps](../../../examples/issue-230/README.md#drive-a-tube-with-pulses).

The reflections matter under a fixed pulse budget. Even with this limit
the pulse stream conveys considerable information from the microphone.
The four-pulse fits drove an average of 43.9% of samples across the
eleven passages, and the five-pulse fits drove 47.1%. Neither the pulses
nor the reflections are measurements inside the reader's vocal tract.
The method requires the take, including any residual noise. It cannot
predict these controls from text or establish a perceptual percentage.

## Does the fit work on the full set?

I then ran [all eleven complete LJ excerpts](../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L144-L166)
at both output rates with fixed settings. I supplied the text without
the marked times. For each take the program serialized the score, rendered
it again, verified identical PCM bytes and removed the response for a
dry comparison. All 22 runs had zero warnings. The mean gives each take
equal weight. Each target is resampled to the test rate.

| Output | Mean dry error | Mean fitted error | Worst fitted error | Under 1% | Under 5% |
| ------ | -------------: | ----------------: | -----------------: | -------: | -------: |
| 16 kHz |        144.46% |            0.646% |             0.806% |    11/11 |    11/11 |
| 8 kHz  |        147.44% |            1.079% |             1.540% |     6/11 |    11/11 |

Each fit uses its target recording. This tests the reconstruction method
on more passages, including some used to design the reader. The original
audio above 4 kHz is absent from the 8 kHz comparison. These measurements
do not cover automatic recognition or count as a test of the default
telephone copier. The [listening example](../../../examples/issue-230/README.md#listen-blind-to-the-five-fitted-takes)
presents the five LJ takes from the first table in a separate blind
comparison with matched bandwidth.

## A separate voice and background test

I heard wind in the [yellow-fish reconstruction][yfit]. A quiet-pause
gate could not remove wind under the words. For a controlled test I
took 400 ms before speech from [that recording][yellow], repeated the
noise through each word and mixed it at a 20 dB whole-file signal-to-noise
ratio. The original LJ word, with no added wind, stays out of the copier.
It is the scoring reference. The copier receives the noisy PCM, the word
“book”, one shared head and the duration of the initial noise segment.
It estimates the noise spectrum and attenuates those bands before
alignment, simulation and fitting. The measurements below exclude the
400 ms lead-in so muting the prefix alone cannot pass.

| Reference             | Mixture    | Simulated output | Error before | Error after |
| --------------------- | ---------- | ---------------- | -----------: | ----------: |
| [Final word][a]       | [Wind][w4] | [Listen][r4]     |       7.253% |      2.268% |
| [Other occurrence][d] | [Wind][w7] | [Listen][r7]     |       7.050% |      2.056% |

[The noise experiment][noise] also evaluates the spectral mask alone
on the first word. At 10, 20 and 30 dB the full-file errors after
filtering were 4.85%, 2.24% and 0.91%. The first version had errors
of 6.37%, 2.57% and 1.05%.
In the [cleaner yellow-fish copy][clean] I heard much less rumble, with
some background still audible. The error against the [filtered estimate][estimate]
is 0.826%. There is no isolated microphone channel to verify the actual
speaker alone in this Common Voice take. The controlled mixtures measure
removal of the added wind. Environmental sound already present in the LJ
recordings remains part of the reference.

### Can the first speech sample affect the noise estimate?

At 22.05 kHz I put a short release immediately after 64 ms of silence.
Although the last analysis window ended at the boundary, the centred
resampler had already mixed some of that release into the window. The
result was a different gain on a quiet tone 96 ms later. The estimator
now takes the prefix before resampling. [The regression](../../../tests/copy-paths.test.js)
compares identical tails with and without the release after silent and
low-level prefixes. It passed at five rates from 16 to 96 kHz. The
[repeat measurements](../../../dev/log/issues/230/pulls/231/data/replay-checks.log#L1199)
matched the published wind results and audio. This isolates a filtering
error. It gives no estimate of the noise already in the source.

### Different wind during speech

The first experiment repeats the wind after the noise-only interval.
I split the same 400 ms into 128 ms for calibration and 272 ms for
mixing. The [experiment](../../../experiments/issue-230-background.mjs)
uses all 84 word spans that fit in the remaining time from the first
eleven passages. Each clip uses the start of that second
stretch of wind. I halved the word level for headroom and set the SNR
on the speech interval alone. The filter and tube received the mixture
as 16-bit PCM. I scored the output after PCM encoding, excluding the
128 ms prefix. Both pulse limits use the same filtered estimate.

| SNR during speech | Mean error, original mask and four pulses | Mean error, revised mask and four pulses | Below 5%, original → revised | Mean error, revised with five pulses | Below 5% with five pulses |
| ----------------- | ----------------------------------------: | ---------------------------------------: | ---------------------------: | -----------------------------------: | ------------------------: |
| 10 dB             |                                   12.500% |                                  10.873% |                        0 → 0 |                              10.836% |                         0 |
| 20 dB             |                                    4.996% |                                   4.411% |                      46 → 69 |                               4.284% |                        72 |
| 30 dB             |                                    2.209% |                                   2.133% |                      83 → 83 |                               1.860% |                        84 |

I first heard rumble under the start of “The”. Much of the wind energy
is below 150 Hz, close to voiced harmonics. The first mask used 62.5 Hz
spacing. With 31.25 Hz spacing and 64 ms windows, the narrower bands
distinguish more of that energy. I also steepened the transition around
six times the noise power to preserve stronger harmonics. I tried these
settings on the same material, so these are development results. The
[archive][archive] includes the original runs and parameter comparisons.

With the four-pulse cap, six of the eight short words in “Printing, then…”
passed at 20 dB, up from four. “May” and the first “of” still missed.
At 30 dB the short “to” in LJ037-0171 had 2.55% error after filtering
but 6.35% after the four-pulse fit. Allowing a fifth pulse helped.
No short word reached 1% under these conditions. Word boundaries can
cut through a sound and all clips use the same wind recording.

## What made the difference

The [previous timing experiment](README.md#how-much-of-the-remaining-error-comes-from-timing)
left errors of 68.8% and 65.3% on “book”. Magnitude changes and shifting
a whole window by one delay could leave the harmonics out of phase.
I investigated adaptive filters and time-varying impulse responses.
Relevant search results included [adaptive tracking of an acoustic response](https://doi.org/10.1109/78.139235),
[spatial response estimation](https://doi.org/10.23919/EUSIPCO63237.2025.11226557)
and [articulatory dynamics in physical tract models](https://doi.org/10.21437/Interspeech.2026-840).
These are related research directions. The implementation and the numbers
here come from this repository's own experiments.

The [offline fitter](../../../src/session/copy-paths.js) uses the existing
studio, FFT, resampler and band response. It estimates signed gains for
74 paths at five-sample spacing, with a row every 76 samples. At 16 kHz
the simulated pressure can arrive 11.56 ms early to 11.25 ms late.
The solver fits the linear interpolation between rows jointly, using
regularized least squares. Each observation involves only two adjacent
rows. A banded matrix of at most 7,474 by 148 doubles (8.44 MiB) is
reused over blocks. The eight-interval lookahead and a fixed shared
boundary keep the paths continuous between blocks.

An early render clicked in “examination”. The first fit hit its gain limit
in quiet releases and independently fitted blocks did not agree at joins.
A signed square root on the microphone pressure reduces the required gain.
I increased the limit to 128 and constrained the join. I no longer hear
that click. See [development logs][archive] for the rejected trials.

**What a control disproved.** Muting the source gives silence. Reversing
the dry word while retaining its fitted response gives 155% and 146%
error. But fitting new controls to the reversed pressure gives just
0.269% and 4.26% error. The model can therefore approximate a take even
with the wrong source. At nearly one signed coefficient per analysis
sample plus band gains, the score acts like a recording-specific encoding.
It is sensitive and can be larger than the WAV. These high fitted scores
cannot establish vocal anatomy, naturalness or transfer to new text.
The [API guide](../../COPY-SYNTHESIS.md#offline-fitting-including-phase)
covers replay and editing.

## A passage outside calibration

At 20:48 UTC on 28 December 2026 I rendered the text of Bookbot row 8
with both reader settings before downloading its audio. The two readers
and filter settings had been chosen on earlier takes. The original
controlled run is in `frozen.log` in [the archive][archive]. The reader
does not open the ninth WAV during synthesis.

| “Printing, then…”                     | Spectral distance |  Pitch RMSE | Relative error |
| ------------------------------------- | ----------------: | ----------: | -------------: |
| [Text, layered reader][layer]         |           9.20 dB |   549 cents |          1.109 |
| [Text, revised articulation][newtext] |           8.64 dB |   621 cents |          1.121 |
| Recording-guided, initial alignment   |          0.157 dB | 0.056 cents |        0.00592 |

I could follow the text-only words, but the tone was buzzy and much
more even than the recording. The [articulated reader](../../../examples/issue-230/text-reader.md)
separates closure and frication, changes emphasis and adjusts the source.
It improved average spectral distance on the four development passages
and this new passage. The pitch and waveform errors here got worse.
I also heard “thin” close to “fin” in the [new question][question].

The first guided copy produced three timing warnings on this passage.
The alignment path collapsed several phones onto one frame and extended
the /b/ in “by” across the preceding pause. The new estimator reserves
time for subsequent releases, keeps the end of a long stop near the
next vowel and respects the existing duration bounds. The burst now
ends at 5.475 s instead of 5.299 s. All six alignment checks returned
zero warnings, including both versions of yellow fish. Infeasible
transcripts still report duration constraints. The linked guided WAV
uses this revised alignment. Spectral distance is now 0.158 dB and
relative error 0.005918. This follow-up saw the reference.

### Another check on new text

I then used this ninth recording for development. The [narrated
reader](../../../dev/log/issues/230/pulls/231/data/LJ001-0009-narrated.wav)
groups “Printing, then, for our purpose” together and breaks before “by”.
Timing RMS fell from 241 to 68 ms. In [three further passages rendered
before downloading the audio](../../../examples/issue-230/text-reader.md#narration-on-unseen-passages),
mean spectral distance fell from 8.82 to 8.37 dB, but timing RMS rose from
150 to 158 ms. All three relative errors exceeded 1.45. The pressure and
pitch changes did not solve the problem of predicting a performance.

### The third reading of “book”

[Listen to the three cuts in order](../../../dev/log/issues/230/pulls/231/data/LJ001-0102-book-comparison.wav)
at low volume. The first is the recording at half amplitude. The second
adds wind at 20 dB during speech. The last is the four-pulse tube driven
from that noisy input after background reduction. I could hear the short
vowel and final release in all three. The words start at 0, 0.530 and
1.060 s. The second cut includes a 128 ms wind sample before the word.
The [regression test](../../../tests/speech-annotations.test.js) uses
only that middle cut to reproduce the last cut exactly.

My first mark at 1.140 s included the start of “is”. On listening again
I moved the cut to the quieter interval at 1.120 s after the release.
The [earlier split](../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L481-L487)
gave 3.135% error on “book” at 20 dB. With the revised split, the
[error during speech](../../../dev/log/issues/230/pulls/231/data/background.log#L300-L302)
was 10.000% in the mixture, 3.001% after filtering and 3.031% after
the tube. This measures recovery of the signal before adding wind.
Any sound already on the narrator's microphone remains in that signal.

I kept the wind, filter and pulse limits fixed and tested all 27 spans
up to 272 ms in the three later passages. The [81 mixtures](../../../dev/log/issues/230/pulls/231/data/background.log#L264-L344)
use the same wind split as above. The changed duration of “is” took the
four-pulse count at 20 dB from 20 to 21. No word reached 1% at either limit.

| SNR during speech | Mean error with four pulses | Below 5% with four pulses | Below 5% with five pulses |
| ----------------- | --------------------------: | ------------------------: | ------------------------: |
| 10 dB             |                     11.434% |                      0/27 |                      0/27 |
| 20 dB             |                      4.540% |                     21/27 |                     23/27 |
| 30 dB             |                      2.276% |                     27/27 |                     27/27 |

For the complete second passage, compare the [recording](../../../dev/log/issues/230/pulls/231/data/LJ001-0102.wav),
[five-pulse tube](../../../dev/log/issues/230/pulls/231/data/LJ001-0102-tube-5.wav)
and [text-only narration](../../../dev/log/issues/230/pulls/231/data/LJ001-0102-narrated.wav).
The following tests use the original recordings without added wind.
I refitted the [tube](../../../dev/log/issues/230/pulls/231/data/tube.log#L16-L18)
and [output response](../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L475-L480)
separately for each performance. Each score survived JSON replay with
identical PCM. The dry simulations had 136–152% error across both rates.

| Recording  | Tube, four | Straight, four | Tube, five | Straight, five | Fitted response at 16 kHz | Fitted response at 8 kHz |
| ---------- | ---------: | -------------: | ---------: | -------------: | ------------------------: | -----------------------: |
| LJ001-0101 |     1.262% |        12.372% |     0.675% |         6.995% |                    0.754% |                   1.123% |
| LJ001-0102 |     1.058% |        10.393% |     0.602% |         4.997% |                    0.570% |                   1.060% |
| LJ001-0103 |     1.005% |         9.056% |     0.598% |         3.945% |                    0.663% |                   1.934% |

## Limits on the requested conclusion

The fresh text-only example misses both thresholds. A fixed output for
“book” cannot coincide with both performances under the sample metric.
The [two-take bound](../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L197-L473)
gives a minimum worst-case error of about 0.715. That result concerns
identical inputs and exact performance timing. It leaves room to improve
voice identity and pronunciation with context. One next physical test
would measure closure timing and vocal-fold motion simultaneously with
an isolated microphone channel. The public mono files lack those signals.

The [speaker comparison](../../../examples/issue-230/README.md#compare-speaker-identity-across-sentences)
uses the three new passages and prompts with different words. It isolates
the question of speaker identity from the instruction to judge naturalness.

No screened human listeners submitted results for the [blind studies](../../../examples/issue-230/README.md#compare-the-text-only-reader-with-ten-recordings).
Agreement with a waveform cannot supply those judgments. The condition
for adding speaker presets remains unmet. I found no reproducible defect
in a third-party library or service during this work.

[a]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-reference.wav
[b]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-0.wav
[c]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-paths.wav
[d]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-reference.wav
[e]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-0.wav
[f]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-paths.wav
[exam]: ../../../dev/log/issues/230/pulls/231/data/known-reference.wav
[edry]: ../../../dev/log/issues/230/pulls/231/data/known-plain.wav
[efit]: ../../../dev/log/issues/230/pulls/231/data/known-paths.wav
[modern]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002.wav
[mdry]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-plain.wav
[mfit]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0002-paths.wav
[apollo]: ../../../dev/log/issues/230/pulls/231/data/common_voice_en_23802082.mp3
[adry]: ../../../dev/log/issues/230/pulls/231/data/apollo-plain.wav
[afit]: ../../../dev/log/issues/230/pulls/231/data/apollo-paths.wav
[new]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009.wav
[ndry]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009-plain.wav
[newfit]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009-paths.wav
[yellow]: ../../../dev/log/issues/230/pulls/231/data/common_voice_en_18399610.mp3
[ydry]: ../../../dev/log/issues/230/pulls/231/data/yellow-plain.wav
[yfit]: ../../../dev/log/issues/230/pulls/231/data/yellow-paths.wav
[w4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-wind.wav
[r4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-reduced.wav
[w7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-wind.wav
[r7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-reduced.wav
[clean]: ../../../dev/log/issues/230/pulls/231/data/yellow-cleaner.wav
[estimate]: ../../../dev/log/issues/230/pulls/231/data/yellow-estimate.wav
[layer]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009-fitted.wav
[newtext]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009-articulated.wav
[question]: ../../../dev/log/issues/230/pulls/231/data/new-articulated.wav
[log]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L167-L196
[noise]: ../../../dev/log/issues/230/pulls/231/data/background.log
[archive]: ../../../dev/log/issues/230/pulls/231/data/paths-development.tar.gz
[tube4]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-tube.wav
[tube7]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-tube.wav
[tube9]: ../../../dev/log/issues/230/pulls/231/data/LJ001-0009-tube.wav
[tubelog]: ../../../dev/log/issues/230/pulls/231/data/tube.log
