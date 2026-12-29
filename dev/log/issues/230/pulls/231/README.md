# Evidence for issue 230

[Issue](https://github.com/konard/voice-simulator/issues/230) · [Pull request](https://github.com/konard/voice-simulator/pull/231) · [Case study](../../../../../../docs/case-studies/issue-230/README.md) · [Reproduce](../../../../../../examples/issue-230/README.md)

All paths below are relative to [data](data). The case study links the audio
in listening order. The data directory contains original clips, new renders,
machine-readable measurements and initial GitHub snapshots. The scripts live
in `experiments/issue-230-*`. Raw timing and memory readings depend on hardware.

To keep the pull request within GitHub's 300-file diff limit, six logs
collect earlier runs without changing their contents. Each section
starts with the original filename and byte count. The tables use these
original names. Search the six logs by filename or follow the case study links to the relevant line ranges.

- [Geometry and pressure](data/tract-trials.log) and [voice calibration](data/voice-trials.log)
- [Phrase calibration](data/phrase-trials.log) and [physical layers](data/layer-trials.log)
- [Copy synthesis and word transfer](data/copy-trials.log) and [focused checks](data/study-checks.log)

The [archive](data/intermediate.tar.gz) holds 63 intermediate files from the
experiments in the tables below, including early test logs, grid sweeps and
discarded WAV drafts. Run `tar -tzf intermediate.tar.gz` in `data` to list
their names or `tar -xzf intermediate.tar.gz` to restore them there. The
listening examples and linked measurements can be used directly.
The archive SHA-256 is
`552f087334826cc95a2fa8b734f71198f15b52b1f4da748bd1445e42d190c5a8`.

| Files                                                                                                      | Contents                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issues-230*.json`, `timeline-*.json`, `pulls-231*.json`, `issues-231-comments.json`                       | Issue, sub-issues, timelines, draft, conversation, inline comments and reviews at investigation time                                                                |
| `research.json`                                                                                            | Literature search metadata. Links to the primary sources and interpretation are in the study.                                                                       |
| `speech.json`, `LJ037-0171.wav`, `LJ025-0076.wav`                                                          | Public-domain LJ Speech recordings from Keith Ito and Linda Johnson, with transcripts and split                                                                     |
| `bookbot*.json`, `bookbot-*.log`, `LJ001-*.wav`                                                            | Bookbot row manifests, retrieval, eight clips, comparisons, short listening examples and regression tests                                                           |
| `expression.log`, `LJ025-0076-expression.wav`                                                              | Rejected pitch and expression search and held-out render                                                                                                            |
| `resonances*.log`, `*-resonances.wav`                                                                      | Alternative text-only reader, source and filter trials, sampling rates, listening examples and regression checks                                                    |
| `contour.log`, `phrase-*.log`, `*-phrasing.wav`                                                            | Pitch contours, first trials, six-clip fit, new data fetch and four separate passages before recalibrating the frequency response                                   |
| `refit*.log`, `*-refit.wav`                                                                                | Six-clip response calibration, comparison on four other passages including the short LJ001-0008 example, Apollo and regression checks                               |
| `common_voice_en_*.mp3`, `apollo.*`, `yellow.*`                                                            | Two CC0 English Common Voice 22.0 clips. Each TSV retains file, sentence ID and text. Each TXT is the exact byte range used by the dataset loader.                  |
| `phrases.log`, `validated-matches.txt`, `train-shards.json`, `*-search.log`, `mirror.log`, `registry*.log` | Text corpus, selected matches, shard sizes, successful range searches, clean fetch and checksums. The large indexes were streamed and contributor fields discarded. |
| `tune.log`, `speech.log`, `response.log`, `phones.log`, `balance.log`                                      | Physical settings, new text, static equalization, three-frame and five-frame phoneme controls                                                                       |
| `*-base.wav`, `*-simulated.wav`, `*-tuned.wav`, `*-phones.wav`                                             | Text inputs with the voice and calibration specified in the study                                                                                                   |
| `geometry*.log`, `pressure.log`, `first-pressure.log`, `dense.log`, `vowel-*.wav`                          | Before and after opening tables, 100 ms integration test, initial 20 ms density probe and 100 ms density comparison                                                 |
| `solvers.log`, `waveguide-*`, `fdtd2d-*`, `fdtd3d-*`                                                       | One articulation through three scalar CPU solvers, before and after filtering                                                                                       |
| `copy*.log`, `known*.log`, `apollo-copy.log`, `*-plain.wav`, `*-matched.wav`, `known-reference.wav`        | Decoded and supplied labels, band trials and same-score ablations. Numeric suffixes denote earlier single-pass experiments, with 62 indicating 62.5 Hz.             |
| `full.log`, `full.wav`, `full-score.json.gz`, `telephone.*`                                                | Complete LJ037-0171 via Rust/Wasm, compressed editable score, and separate 8 kHz JS run on the short excerpt                                                        |
| `*-test.log`, `geometry-tests.log`, `parity.log`, `public.log`, `new-measured.log`                         | Focused controls, scalar parity and regression outputs at successive revisions                                                                                      |

Use `gzip -dc` to recover the score JSON. It contains the gain track and should
be treated as speech content. The [registry](../../../../../../datasets/registry.json)
pins the original bytes and licences. Scores and simulations are outputs of
these experiments. No human ratings are included.

## Verification

- `precision-midpoint.log` and `precision-before.log` compare uniform subdivision
  at 9ea0d3b3 with the reference integral. `precision.log` and `precision-tests.log`
  cover the split quadrature at f84278bb. The earlier geometry, pressure, dense
  grid and solver readings have the suffix `-midpoint.log`. The unsuffixed
  files and corresponding WAVs use the split quadrature.

- `final-tests.log` contains the ten focused checks and one scalar Wasm
  parity check. `copy-verbose.log` tests CLI output separation. `verbose.log`
  records the diagnostics from the 8 kHz example with the flag enabled.
- `performance.log` and `performance-tiers.json` come from the [CPU run](https://github.com/konard/voice-simulator/actions/runs/52295459586).
  The [8 kHz geometry run](https://github.com/konard/voice-simulator/actions/runs/52295469272)
  and [copy run](https://github.com/konard/voice-simulator/actions/runs/52298820504)
  produced [`lowest-fe60928.log`](data/study-checks.log#L903-L994) and [`lowest-0fc39d6.log`](data/study-checks.log#L995-L1095). The latter also
  supplies the [published matrix](../../../../../../docs/reports/lowest-settings.md).
  All three passed their regression gates.
- [The second performance run](https://github.com/konard/voice-simulator/actions/runs/52303554890)
  passed all seven test files after the incisor change. See [the log](data/tract-trials.log#L338-L526)
  and [the tier results](data/performance-final-tiers.json). The [complete benchmark
  artifacts](data/benchmarks.tar.gz) contain the two sets of CPU results
  (`performance` and `performance-final`) and both sets of 8 kHz results
  (`lowest` and `lowest-final`), including each underlying JSON report.
- [`example-52297482456.log`](data/study-checks.log#L1096-L1106) preserves the failing summary at lines 224–228
  of the [packaging log](https://github.com/konard/voice-simulator/actions/runs/52297482456/job/161744243662).
  GitHub could not supply a macOS runner. No package code ran in that job.
  The [next run](https://github.com/konard/voice-simulator/actions/runs/52300037745)
  acquired a runner and passed with the same workflow.
- [Superseded checks](data/study-checks.log#L1107-L1122) on 9ea0d3b3 include a checkout
  cancelled during Git fetch (lines 355–357 of the [links job](https://github.com/konard/voice-simulator/actions/runs/52302368942/job/161752245078)).
  Link validation itself passed, and the [next gate](https://github.com/konard/voice-simulator/actions/runs/52303563804) succeeded.
  The queued macOS package job had no steps. The checks gate identified
  cancellation of Bun and Deno after the revision changed (lines 32643–32648).
- [`example-52303563907.log`](data/study-checks.log#L1123-L1128) records the same macOS capacity failure on
  f84278bb at lines 224–228 of the [first attempt](https://github.com/konard/voice-simulator/actions/runs/52303563907/job/161765181490).
  The [automatic retry](https://github.com/konard/voice-simulator/actions/runs/52303563907/job/161774051254)
  failed for the same reason on line 227. See [the second log](data/study-checks.log#L1129-L1134).
- [Listening test build and browser check](data/study-checks.log#L370-L395) records
  the initial three trials, successful audio metadata loads and two focused tests.
  [The extended study](data/study-checks.log#L396-L410) adds a fourth trial and includes
  the phrased voice. Chromium loaded all 24 audio files. No ratings were entered.
- [The final focused checks](data/study-checks.log#L436-L533) cover all 39
  regression checks. [Static checks](data/study-checks.log#L411-L435) include project
  policy and the JS and Rust capability matrix.
- [Missing gain before validation](data/study-checks.log#L659-L693) shows how a hole in
  a JavaScript array went undetected. [After validation](data/study-checks.log#L638-L658)
  both missing rows and missing bands raise an error and all eight copy
  and reader tests pass.

## Word comparisons and offline rendering

The [follow-up request](https://github.com/konard/voice-simulator/pull/231#issuecomment-8153871344)
is archived in `issues-231-comments.json`. Open the [listening example](../../../../../../examples/issue-230/compare.html)
from the checkout to compare the two clocks and select repeated words.

| Files in [data](data)                                                                                                   | Contents                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.log`, `freesound-*.mp3`, `fables_01_22_aesop_64kb.mp3`                                                         | Source checks, three CC0 previews and the full public-domain fable                                                                                                |
| `layers.log`, `timing.log`, `breath.log`, `LJ001-0002-{coupled,studio,physical}.wav`                                    | Fold coupling, 479 phone alignments, air supply and room trials                                                                                                   |
| `envelope-fit.log`, `envelope.log`, `pulse.log`, `dynamics.log`, `selected.log`, `repeat.log`                           | Gestures, pressure, pitch, microphone and repeated envelope trials                                                                                                |
| `layers-held.log`, `*-layers.wav`, `layers-fitted.log`, `*-fitted.wav`                                                  | Wider pitch trial followed by the final example with fitted pitch. The `--layers` switch uses the latter.                                                         |
| [Index](data/annotations/annotations.js), [acoustic tracks](data/annotations), `annotate.log`                           | Two clocks and acoustic summaries per interval, frame arrays and planned syllables for 16 pairs                                                                   |
| `word.log`, `LJ001-*-book-*.wav`                                                                                        | Two occurrences on the waveguide and 1, 0.5 and 0.19 cm grids. Suffix 0 means dry. Suffixes 1 and 2 count calls to the band fitter.                               |
| `refine.log`, `*-refine-*.wav`                                                                                          | Repeated calibration from the saved dry simulations. The final number counts rounds.                                                                              |
| `transfer.log`, `book-*.wav`                                                                                            | Three timing and pitch targets, with a comparison of repeated gestures between two readings                                                                       |
| [Browser checks](data/study-checks.log#L29-L268), [desktop](data/compare-desktop.png), [mobile](data/compare-small.png) | Seek failure and successful retest, all 411 buttons and 32 full files checked, five blinded trials with 29 files. The listening test requested a missing favicon. |
| [Focused checks](data/study-checks.log#L269-L369), [static checks](data/study-checks.log#L1-L28)                        | 42 local tests and project checks                                                                                                                                 |

### CodeQL review

The [security run](https://github.com/konard/voice-simulator/actions/runs/52326319023/job/161833674902)
on e1cdf7a0 rejected three paths from the recording selector to the two
offline WAV URLs and the track download. See [lines 6526–6530 and 7475–7481](data/study-checks.log#L1135-L1160)
and the individual comments in `pulls-231-comments.json`. The selector now
only supplies an index into the bundled identifiers. The final browser
check changes an option value and verifies all three filenames stay fixed.

The [replacement run](https://github.com/konard/voice-simulator/actions/runs/52327607495)
passed and all three threads were resolved. The same push superseded
[tests](https://github.com/konard/voice-simulator/actions/runs/52326319048)
(lines 32564–32569 of the run log) and a queued
[macOS package](https://github.com/konard/voice-simulator/actions/runs/52326319030/job/161834290327)
with no steps on the previous commit.

## Timing adjustments

[The arrival-time log](data/copy-trials.log#L117-L143) records both readings of “book”.
`fixed` and `variable` adjust time after the gain fits, `at-N` adjusts
it once after N rounds and `stride-N` adjusts it between groups of N.
The latter rows include every delay in samples, grouped by pass. The
two `*-timed.wav` files use groups of eight. The [43 local checks](data/study-checks.log#L694-L795)
include the new bounded-delay test and both comparison files.

## Repeated words and blind listening

[Repeated words](data/copy-trials.log#L197-L473) lists all 264 pairs and the
repeated three-word sequence in one reader's ten passages. The common
error is the best possible worst-case relative error for one fixed
prediction across two takes. The remaining columns use separate
text-only predictions in context.

[Listening checks](data/study-checks.log#L1296-L1426) records two ten-trial study
builds, empty result counts, browser metadata checks and SHA-256 hashes
for the page files and stimuli. The [guide](../../../../../../examples/issue-230/README.md#compare-the-text-only-reader-with-ten-recordings)
covers reproduction and screening. The [45 focused checks](data/study-checks.log#L534-L637)
include the error bound and synthetic test fixtures for response
validation. No test fixtures enter the listening results.

## Review at 593f12fe

The [requirements and evidence matrix](../../../../../../docs/case-studies/issue-230/requirements.md)
covers the initial draft and the [request to continue](https://github.com/konard/voice-simulator/pull/231#issuecomment-8158213132).
The [compressed snapshot](data/review-593f12fe.json.gz) supplements the earlier
API files. It includes the request as edited at 20:33 UTC on 28 December
2026 and the return to draft at 20:36.

From this directory, inspect the requests, CI results and draft log summary
with the following commands.

```sh
gzip -dc data/review-593f12fe.json.gz | jq -r '."issues-230".body, (."issues-231-comments"[] | .body)'
gzip -dc data/review-593f12fe.json.gz | jq '.runs[] | {name, conclusion, jobs: [.jobs[] | {name, conclusion}]}'
gzip -dc data/review-593f12fe.json.gz | jq '."draft-log"'
```

- The `issues-*` and `pulls-*` keys identify paginated GitHub REST
  endpoints. The snapshot keeps public titles, bodies, identifiers, times,
  review locations, event details and commit messages. It omits account
  profiles, email addresses, signatures and repository metadata. There
  were 10 issue events, 50 PR events, five PR conversation entries, three
  inline comments and one review. Issue comments and sub-issues were empty.
- `runs` records the [checks and release](https://github.com/konard/voice-simulator/actions/runs/52334291572),
  [link](https://github.com/konard/voice-simulator/actions/runs/52334291508),
  [security](https://github.com/konard/voice-simulator/actions/runs/52334291445),
  [workflow](https://github.com/konard/voice-simulator/actions/runs/52334291443)
  and [example](https://github.com/konard/voice-simulator/actions/runs/52334291538)
  runs on `593f12fe`. The job and step summaries distinguish 38 successful
  jobs from 11 skipped ones. All five workflows succeeded by 16:23 UTC.
  These conclusions apply only to that head.
- `draft-log` identifies the file linked from the [previous session](https://github.com/konard/voice-simulator/pull/231#issuecomment-8157056930)
  by byte count and SHA-256. The trace mixes execution records with private
  session content. Only aggregate metadata is retained. Minute and severity
  counts cover timestamped log prefixes. Command counts include parseable
  JSON records up to 1 MiB with an integer exit code. A nonzero exit can
  describe a negative test or an interrupted command. Use the individual
  experiment logs above to interpret outcomes.

## Recording-guided reconstruction and new text

[Listen and compare](../../../../../../docs/case-studies/issue-230/paths.md) · [Commands](../../../../../../examples/issue-230/README.md#reconstruct-a-recording)

- [Articulation](data/voice-trials.log#L210-L232) records text-only trials and the
  question in `new-control.wav` and `new-articulated.wav`. The [ninth row](data/bookbot-fresh.json)
  adds a separate comparison, 19 words, three intervals and 756 original
  frames. At this point the index covered 17 clips, 84 intervals and 430 words.
- [Path measurements](data/copy-trials.log#L167-L196) compare dry pressure, the gated
  reference and each `*-paths.wav` at 16 kHz. The two `*-reference.wav`
  word crops are cut from the marked LJ recordings. `wrong` and `refit`
  use reversed pressure with the original and newly fitted controls.
- [Background measurements](data/background.log) compare each `*-wind.wav`
  against the corresponding `*-reduced.wav`. A null prefix reduction
  denotes a silent output prefix or a speech-only comparison. For yellow
  fish, `yellow-estimate.wav` is a filtered input and `yellow-cleaner.wav`
  is its recording-guided simulation.
- [Before](data/player-before.png), [desktop](data/player-after.png) and
  [phone](data/player-mobile.png) show the standalone comparison. The
  keyboard, cancellation, selector and file/HTTP checks run in Chromium.
- [Development archive](data/paths-development.tar.gz) contains the nine-row
  download and verification log, word indexing, two browser checks, six
  alignment cases before and after, failing regressions, CLI traces and
  focused tests. `frozen.log` predates the alignment change. `updated-cli.log`
  records three score-only replay checks. `path1` through `path5` show
  exploratory sweeps of source, delay spacing, tap count, hop, penalty,
  error and gain statistics. `path6` through `path10` retain the measured
  trials from the first clipped result through pressure compression,
  the final 74-tap fit and the shared join.
- [Link checker run 52384439887](https://github.com/konard/voice-simulator/actions/runs/52384439887)
  line 286 on `7ba414c5` found that the linked case study page had not
  been included in that push. The page is included above.
- [Bun run 52384439710](https://github.com/konard/voice-simulator/actions/runs/52384439710)
  lines 16365–16372 and [the local regression](data/study-checks.log#L1207-L1295)
  show matching values with different object identities. After adding
  and clearing a custom pronunciation, a nonzero lexicon revision kept
  the recognizer from using its prepared telephone references. Revision
  zero now identifies the shipped lexicon again after a clear. Distinct
  overrides still get distinct keys. The identity check passes on Bun
  and Node, including when the same test first changes a pronunciation.
- [Complete narrator runs](data/copy-trials.log#L144-L166) cover the first eleven LJ files
  at 8 and 16 kHz with one voice, identical fitting settings per tier
  and score-only replay. [Replay checks](data/replay-checks.log) contain
  the last-sample regression, 75 focused tests, and a browser check of
  all 36 listening files. The shared listening page uses an inline icon
  to avoid the earlier request for a missing favicon.
- [Tube runs](data/tube.log) record the follow-up after the reversed
  pressure control. The [tube study](../../../../../../docs/case-studies/issue-230/paths.md#can-a-tube-reproduce-a-word-without-a-fitted-output-response)
  compares the two words, their wind mixtures and the first eleven passages.
  Each row reports two pulse limits and a separate straight tube fit at
  each limit. The `*-tube.wav` downloads use the lower limit. The
  [mobile player](data/player-mobile.png) shows a later five-pulse render.
  [Playback and regression checks](data/replay-checks.log)
  include the single-pulse recurrence, silence, word comparisons, mobile
  layout, keyboard selection, local and HTTP playback and passage seeking.
- In the [development archive](data/paths-development.tar.gz),
  `lattice.log` compares pulse strides and grouping before pivoting,
  `sparse.log` and `pivot.log` record threshold sweeps before and after
  choosing omissions by incremental cost, and `groups.log` tests larger
  groups. The sweep columns are clip, tilt, maximum pulses per group,
  threshold, fitted density and error, straight density and error.
  The first log instead gives group size, stride and the two errors
  after clip and tilt. These exploratory runs used output de-emphasis.
  The published renderer puts the fixed pole at the source.
- The [wind follow-up](../../../../../../docs/case-studies/issue-230/paths.md#different-wind-during-speech)
  separates noise calibration from the wind added to each word.
  [252 trials](data/background.log#L12-L263) give clip, start and end in
  ms, word, speech SNR in dB and relative waveform errors. `tube` and
  `tube5` use four and five pulses per six samples at most. The [checks](data/replay-checks.log#L406)
  include 80 Node tests, the three regressions in Bun and Deno and local
  playback of the revised yellow fish file on a phone-sized viewport.
- In the [development archive](data/paths-development.tar.gz), `wind-before.log`
  repeats the word comparisons using the previous mask with four pulses.
  `noise-regression.log` shows the failing 10 dB test and `wind-old-mask.log`
  shows the 20 dB failure on “our” using the old mask. `noise-align.log`
  checks the six alignments again and `wind-cli.log` records the new copy.
  `noise-stats.log` gives RMS and band energy fractions in percent for
  the wind prefix, remaining wind, all wind and eight words. The two
  `noise-sweep` logs compare hop, band spacing, noise multiplier, mean
  and maximum percent error at 20 dB, count below 5% and mean and maximum
  at 10 dB. `noise-short.log` compares multiplier and exponent for the
  two “book” clips and all eligible words. These exploratory comparisons
  precede the extra headroom and tube simulation in the published trials.

## Text-only transfer at c361d89f

- [Narration](../../../../../../examples/issue-230/text-reader.md#narration-on-unseen-passages)
  covers five development passages and three consecutive new texts. The
  [results](data/narration.log) give the sixteen hashes, recording statistics,
  scores of both readers and unweighted means. LJ001-0009 became development
  material for this comparison. All nine WAVs from the three new passages are available directly.
- [The archive](data/narration.tar.gz) includes the other two comparisons,
  the question and the Bookbot manifest. `prerender.log` and `fetched.log`
  record the order of the initial CLI renders and downloads. Its SHA-256 is
  `0542a43769df024745273daaf97ec1a003b09886c60f93aa7a638dc9446fc5b1`.
- In `transfer/development`, `dynamic*.log` gives the initial diagnosis.
  The six `narration` runs explore pitch alone, phrase breaks, the remaining
  passages, a preference for auxiliaries, a lighter source and the final
  balance with a dental profile. Early level diagnostics used 160-sample
  hops at 16 kHz. The final experiment uses the pitch track's actual frame
  starts. The first pressure test assumed exact zero during pauses. Smoothing
  leaves small positive values, so the test now checks the pressure law.
  The complexity warning was removed by extracting the rule for short asides.

## Blind speaker comparison

[Instructions](../../../../../../examples/issue-230/README.md#compare-speaker-identity-across-sentences)
and [checks](data/replay-checks.log#L726) cover the three new passages.
Chromium reached `canplay` on all 16 files over loopback HTTP. The checks
include the five distinct files for the first trial, their levels and
rates, and a mock submission for analysis. No human responses were supplied.

## Three more recordings in the word player

- [New annotations and checks](data/replay-checks.log#L875) cover
  LJ001-0101 through LJ001-0103. The [index](data/annotations/annotations.js)
  now has 482 words and 95 listening intervals across 20 recordings.
  Each of the three adds measured and simulated tracks, a baseline,
  articulation and a separately timed narration. Rebuilding the blind
  study from these files preserved all 16 WAVs byte for byte.
- [Tube fits](data/tube.log#L16-L18) give the four- and five-pulse
  comparisons with refitted straight tubes. [Response fits](data/copy-trials.log#L475-L480)
  give measurements at 16 and 8 kHz. The [complete tube example](data/LJ001-0102-tube-5.wav)
  uses the higher pulse limit.
- [Changing wind](data/background.log#L264-L344) covers 27 more short
  words at three noise levels. The [first cut](data/copy-trials.log#L481-L487)
  included the start of “is”. The [audio comparison](data/LJ001-0102-book-comparison.wav)
  uses the revised cut. See the [analysis](../../../../../../docs/case-studies/issue-230/paths.md#the-third-reading-of-book)
  and [reproduction commands](../../../../../../examples/issue-230/README.md#repeat-on-three-later-passages).
- [Noise calibration checks](data/replay-checks.log#L1199) show a release
  just outside the marked interval affecting a later tone at 22.05 kHz.
  Cutting the prefix before rate conversion removed the effect. The
  333 changing-wind trials, the “book” comparison and the yellow-fish
  estimate, render and replay matched the archived results.
