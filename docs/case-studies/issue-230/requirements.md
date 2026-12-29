# Issue 230 requirements and evidence at 593f12fe

This is the starting point for the [17:16 review][review], including its
20:33 edit on 28 December 2026 UTC. It separates what the previous draft
showed from what the reviewer asked to see next. For subsequent results,
see the [follow-up experiments](paths.md), [case study](README.md) and [evidence index][index].

## Requests in order

1. [Issue 230][issue] asks for pleasant, realistic speech. Find public-domain
   or CC0 examples matching the Apollo and yellow-fish sentences, explain
   Mozilla access and investigate Bookbot. Isolate a short example, listen
   and iterate. Compare 1D, 2D and 3D. Increase detail and precision by
   100–1,000 times on a CPU using Rust or Wasm. Aim for perfect reconstruction
   and roughly 99% agreement on arbitrary text. Fit different speakers only
   after solving one.
2. The issue also asks for logs and data under `dev/log/issues/230/pulls/231`,
   a timeline, requirements, root causes, solution plans, online research and
   reusable components. Add diagnostics where evidence is thin, fix shared
   causes everywhere and report any reproducible upstream defects with an
   example, workaround and proposed code change.
3. [The first follow-up][first] asks for male, female and child examples,
   browser listening and individual files from Common Voice, Bookbot, LibriVox
   and Freesound. Annotate 10–20 recordings in detail, compare repeated
   words and phrases, and reconsider physical layers. Offline rendering is
   acceptable even for a single word if the result is perfect.
4. [The automated review][codeql] flags three uses of selector text in file
   paths in the comparison page.
5. [The second follow-up][review] rejects the previous result. Put playable
   or downloadable evidence of actual simulation in the PR description.
   Match the **voice alone** by at least 95%, ideally 99%, excluding outside
   noise. Listen for defects, check generalization beyond test samples,
   and make the interface modern and easy to use.
6. The same follow-up asks for an inventory before validation, consistent
   changes across code and documentation, logs, tests, corrections for
   errors, warnings and false results, and passing CI/CD. Both requests
   specify one PR and session with no deferred requirements. Parallel
   assistance was optional, initially up to three agents and later up to six.

The [snapshot][snapshot] has no issue comments or child issues. The other
PR messages are session and CI notices. The draft log appeared at 16:34,
the readiness notice at 16:38 and the new request at 17:16. The PR returned
to draft at 20:36. The work spans sessions on the same PR.

## Evidence matrix

Each row refers to the previous draft through `593f12fe` only. A passing
engineering check establishes its specific invariant. Listener judgments and
measurements of voice fidelity require separate evidence.

| Request                                           | Evidence and cause                                                                                                                                                                                                                                                   | Disposition at the baseline                                                                                                                                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find the two sentences                            | [Lookup and access](README.md#find-the-two-recordings) pin Common Voice 22 clips 23802082 and 18399610. The task page rotates takes.                                                                                                                                 | Both texts matched. Identifying the original listening events would require clip IDs.                                                                                                                          |
| Cover four catalogues and different ages          | [Catalogue](README.md#listen-to-the-same-word-across-recordings) gives licences, playback and file links, including two child previews.                                                                                                                              | Examples available. Source labels describe the speakers.                                                                                                                                                       |
| Focus on one speaker before adding presets        | Ten LJ recordings include eight Bookbot rows. The [reader](../../../examples/issue-230/README.md) shares one head across texts.                                                                                                                                      | Keep the gate closed. Other speakers supply references and the male control uses a stock preset.                                                                                                               |
| Isolate, listen and iterate                       | [Short comparison](README.md) holds the score fixed over 1.5 seconds. The guided version improves clarity, but consonants remain weak.                                                                                                                               | Compare matched-level originals, dry simulations and guided versions independently.                                                                                                                            |
| Explain solver similarity and increase CPU detail | [Solver comparison](README.md#are-the-solvers-different) holds gestures fixed. Sparse sampling missed tooth edges. [Integration](README.md#precision-at-the-teeth) used 125× and 1,000× sampling. [Pressure](README.md#pressure-grid) went from 598 to 67,371 cells. | CPU feasibility demonstrated. Correcting the boundary changed spectral distance by less than 0.001 dB. Grid size alone cannot establish voice accuracy.                                                        |
| Improve physical layers                           | [Layer controls](README.md#separating-the-lungs-vocal-folds-tract-and-room) separate fold coupling, breath, resonances and room response.                                                                                                                            | Four passages improved spectrally. Voicing disagreement rose from 20.3% to 21.2%. Inspect source timing separately.                                                                                            |
| Annotate words and phrases                        | [Tracks](README.md#what-the-annotations-measure) cover 411 words in 81 intervals across 16 recordings. [Repeated words][pairs] include 264 pairs.                                                                                                                    | Compare both clocks and inspect the 10 ms tracks. Boundaries are estimates and phoneme labels come from the model.                                                                                             |
| Perfect one offline word                          | [Timing controls](README.md#how-much-of-the-remaining-error-comes-from-timing) alternate spectral fitting and local delays.                                                                                                                                          | Still open. Two guided readings of “book” have relative errors 0.688 and 0.653. Test closure timing and phase under controlled capture.                                                                        |
| Prove 95–99% voice similarity in the PR           | [PR snapshot][snapshot] links originals, dry renders and guided results. Measured gains and delays carry information from the target. Environmental sound and voice were mixed in the recordings.                                                                    | Files were available. A voice-only percentage was unproven. Use clean references, disclose target inputs and define the metric before testing.                                                                 |
| Speak arbitrary text                              | [Four further passages](README.md#four-further-passages-from-bookbot) were outside calibration, but their scores informed model selection. One fixed word cannot reproduce several performances exactly.                                                             | Freeze settings before selecting fresh texts. Measure complete utterances independently of the guided task.                                                                                                    |
| Pleasant, human-like speech                       | [Two studies][listening] loaded the stimuli. No participant submitted ratings.                                                                                                                                                                                       | Open. Collect blinded responses and report uncertainty for naturalness, identity and intelligibility separately.                                                                                               |
| Usable interface                                  | [Browser checks][browser] reproduced seek failures without byte ranges. The player loads a seekable blob and has desktop and mobile captures.                                                                                                                        | Standalone example checked. The main app was unchanged. Verify controls, keyboard access and mobile playback across affected views.                                                                            |
| Address the three CodeQL findings                 | [Security review][security] traces all paths to the editable selector.                                                                                                                                                                                               | Resolve paths through the bundled index. Browser tampering check and replacement scan passed.                                                                                                                  |
| Research, diagnostics and repository coverage     | [Research](README.md#research-and-engineering-decisions) reviews physical models and WORLD. [Diagnostics](README.md#regression-checks-and-diagnostics) cover CLI traces, score validation, geometry, JS and scalar Wasm.                                             | No upstream defect established. Keep shared controls covered by parity, malformed-input and silence tests.                                                                                                     |
| Preserve evidence, fix failures and verify CI     | [Logs][index] include rejected settings, failed runs, retries, 45 focused checks and the baseline CI record.                                                                                                                                                         | Five workflows succeeded. [Runtime estimation warnings and low-rate quality misses](README.md#evidence-needed-for-a-claim-of-99) remain visible. Check each new head and distinguish skipped jobs from passes. |

The reviewer gave no formula for a percentage. Under the study's strict
relative waveform error convention, 95% and 99% would require errors at
most 0.05 and 0.01 respectively. That convention includes level, timing,
phase and any background present in the target. It cannot certify a
voice-only match. Nor can a pitch score, a spectral distance or a successful
browser playback check establish perceived similarity.

[issue]: https://github.com/konard/voice-simulator/issues/230
[first]: https://github.com/konard/voice-simulator/pull/231#issuecomment-8153871344
[review]: https://github.com/konard/voice-simulator/pull/231#issuecomment-8158213132
[codeql]: https://github.com/konard/voice-simulator/pull/231#pullrequestreview-6532576394
[index]: ../../../dev/log/issues/230/pulls/231/README.md
[snapshot]: ../../../dev/log/issues/230/pulls/231/README.md#review-at-593f12fe
[pairs]: ../../../dev/log/issues/230/pulls/231/data/copy-trials.log#L197-L473
[listening]: ../../../dev/log/issues/230/pulls/231/data/study-checks.log#L1296-L1426
[browser]: ../../../dev/log/issues/230/pulls/231/data/study-checks.log#L29-L268
[security]: ../../../dev/log/issues/230/pulls/231/README.md#codeql-review
