# What the earlier merges established

The [issue and pull request index](../../../dev/log/issues/232/pulls/235/history/issues.tsv)
covers 136 issues and 99 pull requests through #235, including 97 merged
pull requests. As of the January 1, 2027 snapshot, #232, #233, #234 and #235
were open. GitHub reported zero formal sub-issues for #63, #65, #66 and #83.
The links in their descriptions and closing pull requests identify additional
work, including #150, #153, #155 and #192–229.

The [merge checks for #231](../../../dev/log/issues/232/pulls/235/history/checks-231.tsv)
explain how users could see a deployment while a release remained unavailable.
For commit `5e353a83`, [Pages succeeded](https://github.com/konard/voice-simulator/actions/runs/52422146620).
The [release run](https://github.com/konard/voice-simulator/actions/runs/52422146566)
failed preflight and the Node, Bun and Deno tests. The release job was skipped.
[#234](https://github.com/konard/voice-simulator/pull/234) tracks CI and release verification.
These results concern that merge only.

After the snapshot, [PR #247](https://github.com/konard/voice-simulator/pull/247)
added calibrated phone alignment and offline spectral correction. With
that merge, the [synthetic decoder tests](decoding.md#remaining-acceptance-criteria)
and [24 corrected renderings](inversion-gates.md#human-recordings) passed.
The corrected renders require spectral information from the original
recording. The new human recognition measurements still exceed both
limits in #153. On [main at `a2aaf43f`](https://github.com/konard/voice-simulator/actions/runs/53214217712),
the remaining strict release failure on all three runtimes was the pitch
uncertainty check below.

Reproduce the two API queries below. Keep entries through #235, including
closed items. The checks extract retains the two run IDs above. Status
and titles may change after the snapshot.

```sh
gh api --paginate 'repos/konard/voice-simulator/issues?state=all&per_page=100' \
  --jq '.[] | [.number, (if .pull_request then "pr" else "issue" end), .state, (.pull_request.merged_at // "-"), (.sub_issues_summary.total // "-"), .title] | @tsv'
gh api --paginate 'repos/konard/voice-simulator/commits/5e353a83d38284d269853caf3f15225419ae681b/check-runs?per_page=100' \
  --jq '.check_runs[] | [.name, .conclusion, .html_url] | @tsv'
```

## Pitch measurements and uncertainty

[Issue #63](https://github.com/konard/voice-simulator/issues/63) uses the
median absolute deviation (MAD) of voiced pitch, with 20 frames of 5 ms
per independent measurement. [PR #146](https://github.com/konard/voice-simulator/pull/146)
reported 5.948 Hz for its head A and a limit below 5 Hz. Its
[validation report](../../reports/issue-63-validation.md) describes the
other calibration and synthetic recovery checks.

The live session uses 10 ms hops. Previously the fitter treated 200 ms of
live pitch as one independent measurement and 200 ms of batch pitch as two.
The correction in `1a223fa4` uses the accumulated voiced duration in units
of 5 ms. It keeps the raw frame count, the histogram MAD and the 100 ms
independence assumption. The shared JS orchestration applies this to pitch
and pitch range after histogram analysis. A split-state regression pools
both hop sizes. With equal numbers of 100 and 200 Hz samples and 200 ms
of coverage, the earlier live SD was 74.13 Hz. Both paths now give
52.42 Hz. This is an indicator of spread, with no guarantee of coverage.

The change leaves the original 5 ms fixture unchanged. The test uses
the offline default, [classic](../../../dev/log/issues/232/pulls/235/history/pitch-classic.jsonl).
The app defaults to [continuous](../../../dev/log/issues/232/pulls/235/history/pitch-truth.jsonl)
motion. Run both modes on the same head A and sentence. The last command
fails the strict acceptance test.

```sh
node experiments/issue-63/pitch-truth.mjs
node experiments/issue-63/pitch-truth.mjs --continuous
node --test --test-concurrency=1 --test-name-pattern='reports uncertainty' tests/voice-fit.test.js
```

| Mode       | Pitch and voiced frames         | Frames | Histogram SD (Hz) | Raw SD (Hz) |
| ---------- | ------------------------------- | -----: | ----------------: | ----------: |
| Classic    | Tracked pitch and voicing       |    263 |             5.948 |       5.766 |
| Classic    | Planned pitch on tracked frames |    263 |             5.078 |       5.373 |
| Classic    | Planned pitch and voicing       |    249 |             5.218 |       5.496 |
| Continuous | Tracked pitch and voicing       |    262 |             5.959 |       5.836 |
| Continuous | Planned pitch on tracked frames |    262 |             5.523 |       5.390 |
| Continuous | Planned pitch and voicing       |    250 |             5.208 |       5.442 |

Even the planned pitch contour varies enough to miss the threshold.
Improving pitch tracking alone cannot establish that the prescribed metric
of the planned contour passes. A future evaluation could additionally
measure base-pitch error across independently rendered sentences with the
same head, separating variation between fits from intonation within a take.

### Local pitch in glottal inverse filtering

[Issue #61](https://github.com/konard/voice-simulator/issues/61) allows a
supplied pitch track or a local autocorrelation estimate. With a 1.5-period
Hann window at the lowest candidate frequency, only half a period overlaps
at the longest lag. Dividing by the small window correlation magnifies edge
effects. The JS and Rust estimators now use at least three periods, as in
the full pitch tracker, giving two periods of overlap. The supplied-track
path used by #63 is unchanged.

On “Hello world.” (16 kHz waveguide, seed 1) count frames where local pitch
differs by more than 20% from planned pitch among frames voiced in both.
The [focused checks](../../../dev/log/issues/232/pulls/235/history/inverse-filter.txt)
also measure the separate LF fit criterion of at most 6 dB error. Compare
the previous window with `0e5dfc66` using the same test body and the two
window lengths in `src/recognition/inverse-filter.js`.

| Preset | Previous pitch errors | Revised pitch errors | Previous reliable frames | Revised reliable frames |
| ------ | --------------------: | -------------------: | -----------------------: | ----------------------: |
| Male   |                41/142 |                3/142 |                  112/176 |                 149/176 |
| Female |                50/144 |               10/144 |                  102/169 |                 142/169 |

```sh
node --test --test-concurrency=1 tests/recognition-inverse-filter.test.js tests/voice-fit-numerics.test.js
```

All 28 JS checks passed. These two synthetic voices cannot establish
speaker-independent accuracy. The Rust parity suite now includes a
16 kHz female example and requires a rebuilt Wasm module.

## Remaining evidence by issue

The table traces related follow-ups. Numbers refer to their linked historical
runs. The updated inversion and decoding results above supersede those rows. No listener study was repeated.

| Issues                                | What was delivered                                                                                                                                                                                       | What is unresolved                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #65, #150                             | [PR #149](https://github.com/konard/voice-simulator/pull/149) implemented batch and streaming inversion. [PR #151](https://github.com/konard/voice-simulator/pull/151) measured render-back.             | [0 of 24 recordings](../../reports/recognition-inversion.md) met 9 dB. Mean 60.749 dB versus 61.041 for a constant spectrum. Preserve the metric and report the [scale problem](../issue-150/README.md). Synthetic vowel, sentence, closure and render-back checks remain in `tests/recognition-inversion.test.js`. [Preset recovery](inversion.md) covers a controlled search. |
| #66, #153, #67, #155                  | [PR #159](https://github.com/konard/voice-simulator/pull/159) restored paths across long gaps. [PR #160](https://github.com/konard/voice-simulator/pull/160) improved aggregate rescoring at both rates. | #159 still measured 86.38% phone error against 60% and 50.07% broad-class error against 35%. #160 achieved a 2% synthetic relative reduction against 10%. [New path repairs](decoding.md) require fresh accuracy measurements.                                                                                                                                                  |
| #78, #79, #81, #170, #173–181         | [PR #171](https://github.com/konard/voice-simulator/pull/171) repaired live recognition. #182–190 addressed telephone recognition, memory, streaming, fitting, sessions, copying, modes and app checks.  | The [lowest-settings report](../../reports/lowest-settings.md) still marks #178 failed. Pitch RMSE 3.8514 semitones, timing error 189.3 ms and phone agreement 0.4586 miss 1.5, 30 ms and 0.9 respectively.                                                                                                                                                                     |
| #83, #192, #193, #212, #213, #220–228 | [PR #191](https://github.com/konard/voice-simulator/pull/191) published 15 studies and an evaluation with 5 goals met, 11 unmet and 23 unmeasured.                                                       | [Screened listener data](../../reports/listening/README.md) and a historical sentence baseline are missing. Realism, intelligibility and superiority need independent decisions.                                                                                                                                                                                                |
| #194–199, #214, #215, #217            | [Mode, timing and language checks](../../reports/issue-83-verification.md#gap-table) include 2,514 display checks and 144 mixed-language pairs.                                                          | Display timing needs independent acoustic boundaries. None of those pairs were correctly identified. Telephone round trips had errors in all four languages. Tissue constants and real mode recognition need calibration.                                                                                                                                                       |
| #200–205, #216                        | [Synthetic recovery](../../reports/issue-83-verification.md#known-voice-recovery-201-and-216) and speaker tracking were measured.                                                                        | Every one of 48 pinned real copies missed a limit. Fitted and default recognizers both made 356 edits in 487 held-out phones. Test generalization on unseen speakers and sentences.                                                                                                                                                                                             |
| #206–211, #218, #219, #229            | [Engine, benchmark and provenance checks](../../reports/issue-83-verification.md) cover 360 directed tier changes per runner and 14 archived inputs.                                                     | Four x64 Rust speed targets and two ARM64 recognition targets were missed. Physical mobile and GPU coverage and a fully passing unbounded evaluation are outstanding.                                                                                                                                                                                                           |
| #230, #231                            | [Held-out narration](../issue-230/README.md#evidence-needed-for-a-claim-of-99) separated fitting a recorded performance from reading new text.                                                           | Relative waveform error 1.293 exceeded the proposed 0.01 bound. A perceptual percentage still requires listeners. Keep reference-dependent and unseen-text results separate.                                                                                                                                                                                                    |
