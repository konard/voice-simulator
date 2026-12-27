# Verification for issue 83

[The published evaluation](state-of-the-art.md) measures [main at 2089515a](https://github.com/konard/voice-simulator/commit/2089515a42880ea7f6fdc66c2d395bd3dd630e4d) with seed 1. This page also tracks experiments on [PR 191](https://github.com/konard/voice-simulator/pull/191) in response to the [expanded requirements](https://github.com/konard/voice-simulator/pull/191#issuecomment-8121650545). Keep results from different revisions separate. A completed measurement can show a missed target.

## Evaluation checklist

[Issue 83](https://github.com/konard/voice-simulator/issues/83) has no assigned sub-issues. Its six prerequisites were closed. They provide the [baseline](baseline-quality.md), [listening harness](../../examples/listening-test/README.md), [copy metrics](copy-synthesis.md), [lowest-settings matrix](lowest-settings.json), [performance history](performance-history.json) and device benchmark.

| Step | Implementation and evidence | Limit |
| --- | --- | --- |
| 1. Revision and seed | [Manifest](evaluation.json), [manual workflow](../../.github/workflows/heavy.yml) and [measurement driver](../../experiments/issue-83-evaluation.mjs). Part A identifies each source run. | Historical comparison files retain their original provenance. |
| 2. Build the report | [Generator](../../scripts/state-of-the-art-report.mjs) exports `buildReport` and `goalStatus`. The fixture tests exercise omitted inputs, invalid provenance and all five sections. | Missing inputs count as unmeasured. |
| 3. Acoustic quality | [Part A](state-of-the-art.md#part-a-objective-quality) covers four languages × ten tiers × six clips. The [single-run reproduction](https://github.com/konard/voice-simulator/actions/runs/52128002659) matched all 40 published rows for every acoustic metric. Only wall time and real-time factor changed. The [unbounded run](https://github.com/konard/voice-simulator/actions/runs/46172293455) passed 18 of 30 files. | Baseline rows exist for six tiers. Several acoustic and performance targets failed. |
| 4. Listening materials | [Study registry and commands](listening/README.md) cover four naturalness studies, four recording ABX studies, isolated sounds, three rotating intelligibility forms per language and two copy studies. Each ABX set adds four CC0 recordings. The isolated study uses three one-second vowels with seven conditions. | No verified eligible [ama] or [asa] reference. The four naturalness tests lack the requested npm baseline. `npm view voice-simulator@0.11.31 version` returned E404. A different revision would change the comparison. |
| 5. Participants | [Public invitation](https://github.com/konard/voice-simulator/issues/83#issuecomment-7243433487), headphone and native-language screens, pilot variance estimator and recruitment calculation. | Zero screened participants across 15 studies. Each is underpowered. Three independent pilot participants, a sample-size recalculation and at least 20 screened listeners per test are outstanding. No survey data have been invented. |
| 6. Decisions | [Rules](../../scripts/sota/goals.mjs) and [part B](state-of-the-art.md#part-b-listening-tests) include Wilson and listener-level intervals, paired ratings, transcription errors, copy measures and an optional external yardstick. | No inference about listener preferences is possible. The yardstick never decides a goal. |
| 7. Recognition | [Part C](state-of-the-art.md#part-c-recognition-accuracy) includes 8 kHz, language identification and [published figures](published-references.json) with sources. | Kaldi TIMIT results use other data. FLEURS language identification reached 25/87 at medium. The [golden run](https://github.com/konard/voice-simulator/actions/runs/52134428267) scored 288 single recordings across 48 settings and 144 constructed switches. See the gap table below. |
| 8. Minimum settings and speed | [Part D](state-of-the-art.md#part-d-lowest-settings-matrix) preserves the original matrix. [Part E](state-of-the-art.md#part-e-speed) identifies CPU, tiers, engine, first sound and device benchmark from the [same runner](https://github.com/konard/voice-simulator/actions/runs/46173728547). | The fresh minimum-settings run missed six memory limits and one copy target. |
| 9. Goals | The report maps 39 [vision](../VISION.md) goals to evidence. The 11 unmet and 23 unmeasured rows link to public issues. | Five goals met the decision rules at the pinned revision. |
| 10. Release | [Download](https://github.com/konard/voice-simulator/releases/tag/evaluation-83) contains 319 project WAVs in two archives. The [guide](listening/README.md) specifies both ZIP hashes, commands, anonymity checks and exclusions. Verified the project files against all 15 study manifests and checked the published archive digests. | No recorded or externally generated audio in the release. No audio under the tracked reports and harness directories. |
| 11. Public status | [Vision](../VISION.md), [roadmap](../ROADMAP.md) and [README](../../README.md#how-good-is-it) reference the report and its evidence. | Newer experiments below do not change the pinned goal decisions. |
| 12. Claim check | [Wording guard](../../scripts/check-claims.mjs) runs in `npm run check`. [Publication tests](../../tests/evaluation-publication.test.js) check the committed data and [fixture tests](../../tests/state-of-the-art-report.test.js) exercise the guard and analysis. A [patch changeset](../../.changeset/public-quality-evaluation.md) covers the changes. | Pull-request warnings for inherited measurement gates do not constitute a strict `npm test` pass. |

### Verify the measurement files (#219)

[The manifest](evaluation.json) maps each input to its suite and SHA-256.
Download the named files from the corresponding run artifacts into
`reports/heavy`. Verify the original downloads before regenerating.

```sh
jq -r '.artifacts.files | to_entries[] | "\(.value.sha256)  reports/heavy/\(.key).json"' docs/reports/evaluation.json | sha256sum -c -
node scripts/state-of-the-art-report.mjs --heavy reports/heavy --readme README.md
```

Three copy details and the round-trip file predate embedded commit IDs.
Previously, replacing one of these files with an unrelated result in
the same directory could silently change the published numbers. The
generator now drops an unversioned detail unless its bytes match the
named run. New measurements with their own revision can still be
reported. They do not count as reproducing the archived inputs.
The regression in `tests/state-of-the-art-report.test.js` supplies an
unverified zero-error result alongside a valid matrix.

## Changes since the evaluation

### Sound and reconstruction

- The [ten-tier run](https://github.com/konard/voice-simulator/actions/runs/52123364782) on `a6849f9b` rendered all 240 clips. To reproduce, dispatch `heavy.yml` with `suite=quality` and `evaluation=true`. Average the `mcd`, `lsd`, `vde` and `rtf` fields of the 24 entries per tier in `quality-evaluation.json` under `rows`. Studio scored 66.825 dB, 10.756 dB, 22.4% and 5.261 respectively. Reference scored 68.090 dB, 10.928 dB, 22.4% and 12.031. Higher computational cost did not consistently reduce acoustic error.
- [Oral damping](../SURFACE-LOSSES.md) includes tongue, palate, tooth, lip and moisture controls for 3D, 2D and 1D. The wet/dry difference was 5.90% of default RMS on the short 3D probe. The film model needs calibration. It does not simulate liquid flow. The tests compare JS and Rust/Wasm. A physical WebGPU adapter is needed to verify the device path.
- [Measured voicing](../../experiments/issue-83-copy-compare.txt) lowered the voicing error on two recordings from 29.89% to 16.01% and 29.96% to 23.63%. English log spectral distance worsened by 0.182 dB. [Comparing two glottal sources](../COPY-SYNTHESIS.md#choosing-the-fold-settings) reduced pitch error on both clips, which still miss the 100-cent gate. Run `node experiments/issue-83-copy-compare.mjs` with the Wasm engine built.
- [Voice fitting](../VOICE-SESSION.md) can start with an edited head, a recording or generated speech. The offline fit waits for the complete recording. Run `node experiments/issue-83-recording-fit.mjs`. The first two English recordings went from 2.159 to 1.663 and 2.186 to 1.681 in five passes. The objective is feature distance. It cannot identify unique anatomy or establish perceived likeness.
- The strict pitch, phoneme recognition and render-back tests still expose gaps. For example, the [Node job](https://github.com/konard/voice-simulator/actions/runs/52125239666) measured 5.948 Hz pitch variation against 5 Hz and 79.793% known-language phoneme error against 25%. The [existing policy](../../.github/workflows/release.yml) warns for specified gates on pull requests. The 8 kHz memory smoke check now asserts the original 256 MB limit with the same Node heap and nursery settings as the certification runner.
- Reproduce the small Node 24.22.3 memory probe with `UV_THREADPOOL_SIZE=1 node --max-old-space-size=192 --max-semi-space-size=2 --optimize-for-size scripts/lowest-settings.mjs --row synthesis --engine js --limit 1`. Without and with `--optimize-for-size`, peak RSS measured 223.82 and 195.31 MB. Recognition real-time factor increased from 1.199 to 1.558. Word error stayed at 0.1111. This one item does not certify the full matrix.

### Editing, languages and deployment

- [Portrait and airway guide](../PORTRAIT.md) covers eight automatic landmarks, correction, texture mapping, four estimated face dimensions, scan import, the CC0 Dresden example and rigged models from a local file or HTTPS. The MRI test extracts 61 sections and checks that the fitted dimensions change fixed-seed samples. Surface assets stay separate from the acoustic mesh. The scan fit approximates four dimensions. Individual scanned triangles do not move with articulation. The tests cannot establish photographic likeness or visual superiority over the requested reference.
- [Compact packs](../language-packs.md) add Spanish, French, Portuguese, Indonesian, Arabic, Urdu and Bengali to English, Russian, Hindi and Mandarin. This treats the request as common languages by total speakers with the original four retained. Select a language for audio input. Automatic selection defaults to the original four. After the [French agreement change](../language-packs.md#spelling-from-context), 16 of 22 synthetic control phrases matched at medium and 15 at telephone with one candidate language. Compact lexicons and synthesized speech cannot establish open-vocabulary recognition on human speech.
- [The app](../../examples/universal-app/README.md) uses the React adapter from `@link-foundation/ui` 1.0.0. Its navigation order, density and placement are editable. One app is deployed. The historical app is available through Git history. Live processing uses the device and load controls. A fixed tier, cancellable worker and progress indicator allow longer voice searches. The CPU preview has resolution and material limits. Device coverage is incomplete.
- Chromium checks covered the [desktop](../screenshots/issue-83/desk.png), [tablet](../screenshots/issue-83/tablet.png) and [mobile](../screenshots/issue-83/mobile.png) layouts, [matching](../screenshots/issue-83/fit.png), [portrait editing](../screenshots/issue-83/portrait.png) and [scan](../screenshots/issue-83/scan.png). At 320 CSS pixels the live meters exceeded the page [before](../screenshots/issue-83/before.png) and fit [after](../screenshots/issue-83/after.png). The [browser test](../../scripts/check-app-copy.mjs) asserts both the meter and document width. It also navigates to all seven panels, moves Portrait to the front, enables compact controls and the right-hand viewer, checks the saved layout at three widths after reload and restores the defaults.

These observations cover the linked functions and datasets. They leave the requested universal hardware coverage, accuracy across speakers and languages, historical quality targets and perceptual comparisons unverified.

### Syllable alignment (#196 and #199)

Run `node experiments/issue-83-highlights.mjs medium --golden` and
`node experiments/issue-83-highlights.mjs telephone`. Each command renders
the sample from each of the 11 language packs at seed 1, then recognizes
the audio with that language specified. At each tier the app highlighted
all 142 planned syllables and 142 decoded syllables in the IPA and spelling
or spoken expansion. The 24 real recordings supplied another 270 decoded
syllables. Each check samples onset, midpoint and one millisecond before
the end. These 2,514 checks compare the display to the reported times.
They cannot establish that the decoder found the correct words or that
its timestamps agree with human annotation.

A Hindi reading that retained a final schwa highlighted the whole word
while the IPA advanced. Replay `मोद` with IPA `moːd̪ə` at 0.3 s in the
four-phone, 0.4 s example. The final letter now follows the second IPA
syllable. See the Chromium component [before](../screenshots/issue-83/hindi-before.png)
and [after](../screenshots/issue-83/hindi-after.png) and the retained and
deleted schwa regression in [timeline.test.js](../../tests/timeline.test.js).

In “Hello, world.” the highlighted syllable switches at 177.7 ms.
The text color changed immediately, but the old and new backgrounds
faded for another 80 ms. These Chromium views use the same timeline at
180 ms, with any transitions paused 15 ms into the change. Compare
light mode [before](../screenshots/issue-83/highlight-before-light.png)
and [after](../screenshots/issue-83/highlight-after-light.png), and
dark mode [before](../screenshots/issue-83/highlight-before-dark.png)
and [after](../screenshots/issue-83/highlight-after-dark.png).
The Chromium check in `scripts/check-app-copy.mjs` compares the first
and settled colors when the highlight turns on and off.

### Automatic engine and startup benchmark (#206–208)

Build Wasm and the web app, then run `node experiments/issue-83-engines.mjs`
with Playwright Chromium installed. The script checks CLI engine selection,
HTTP synthesis, the worker that actually starts the utterance, silent
startup and the presence of nonzero samples after Speak. In two clean
Chromium contexts using the web artifact of
[ab6d5ade](https://github.com/konard/voice-simulator/actions/runs/52131454293),
the worker used Rust by default and switched to JavaScript after the three
Wasm requests were blocked. CPU time and longest worker slice were 183.3
and 118.0 ms with Rust, 155.8 and 77.5 ms with JavaScript. The main thread
delivered 13 and 12 animation frames respectively with no task of at least
50 ms starting during either benchmark. These measurements are local
smoke checks. The [published benchmark](state-of-the-art.md#part-e-speed)
uses the pinned runner. Rust in the Node engine by itself means WebAssembly
and does not demonstrate native execution.

The first build requested a SIMD module absent from the web bundle
before fetching the scalar module. The same probe now checks that both
workers request only the bundled module. With the [ee53a430 web artifact](https://github.com/konard/voice-simulator/actions/runs/52151153035),
both requests returned HTTP 200 in Chromium. Blocking this URL forced
both requests to fail and playback used JS. Startup was silent and Speak
returned nonzero samples in each case. The measurements below come from
one local run in each context. No main-thread task of at least 50 ms
began during either benchmark.

| Worker | CPU (ms) | Longest slice (ms) | Animation frames |
| --- | ---: | ---: | ---: |
| Rust Wasm | 206.2 | 106.0 | 15 |
| JS fallback | 179.1 | 95.9 | 13 |

### Solver controls (#195)

Run `node experiments/issue-83-physics.mjs` from the root. To reproduce the
published revision with the same driver, extract `src`, `data` and
`package.json` with `git archive 2089515a` into a separate directory,
give it access to the installed dependencies and pass the directory to
the command. The two revisions (2089515a and a9fec76f) gave the same
reported values. Seed 1, JS, fixed 12 dB headroom and a coupled fold
source were used throughout. Each cell is 10 log10 of the ratio of the
modified signal energy to the control energy.

| Intervention | Medium (waveguide), dB | High (3D), dB |
| --- | ---: | ---: |
| Disable pressure feedback on [ˈama] | −1.5250 | +0.7239 |
| Disconnect only the trachea on [ˈama] | +1.8708 | +0.9402 |
| Double wall losses on [ˈama] | −1.0753 | −2.4312 |
| Halve turbulence amplitude on [sː] | −5.7757 | −6.0045 |
| Move microphone from 10 to 20 cm on [ˈa] | −6.0189 | −6.2244 |
| Move microphone from 10 to 20 cm on [mː] | −6.0205 | −6.4102 |

The probe checks for finite, nonzero output, sensitivity to both
coupling paths, attenuation and agreement within 1 dB of free-field
distance doubling. It measures the entire radiation and microphone
chain. Independent measurements of pressure inside and outside a
human tract are still needed to calibrate the coefficients. Run
`node --test --test-concurrency=1 tests/{interaction,acoustics,radiation,losses,surface-losses}.test.js`
for the solver and boundary tests.

### Live copy and stability (#203)

Reproduce in Chromium by opening the copy panel and copying a 20-second
file. Expanding all controls on each update used to insert 143 rows.
The compact view shows five values and retains the full set
behind **Show all parameters**. Compare [before](../screenshots/issue-83/copy-before.png)
and [after](../screenshots/issue-83/copy-after.png). The live path also
schedules geometry preparation in stages and avoids reshaping a hidden
character. A new fit supersedes unfinished geometry.

Run `node scripts/check-app-copy.mjs --skip-build` against the built web
app. Chromium with the [ab6d5ade build](https://github.com/konard/voice-simulator/actions/runs/52131454293)
reported a 174 ms main-thread task during live fitting under sixfold CPU
slowdown. With the [071312b4 build](https://github.com/konard/voice-simulator/actions/runs/52138526391)
the longest task was 54 ms, below the 100 ms gate. The voice stabilized at
6.40 s at normal speed and 6.83 s at sixfold slowdown, with zero network
requests during each live fit. These tests use synthetic microphone input.

A later [web build](https://github.com/konard/voice-simulator/actions/runs/52167893198)
at `4113f19d` still blocked for 164 ms at sixfold slowdown. Set
`COPY_DIAGNOSTICS=1 COPY_PROFILE=reports/mesh` when running the Chromium
check to inspect the tasks and CPU profiles. In the profiled run the
127 ms timer callback searched all latitude rings of the head in one
step. Yielding between rings let the scheduler pause the search without
showing unfinished surfaces. With the
[64eb9f42 web build](https://github.com/konard/voice-simulator/actions/runs/52168471803)
the longest task at sixfold slowdown was 56 ms. Stability took 6.40 s
at normal speed and 6.54 s at sixfold slowdown, with zero live requests.
The [before](../screenshots/issue-83/mesh-before.png) and
[after](../screenshots/issue-83/mesh-after.png) screenshots show the
live panels at normal speed. The timings come from the observer in the
test. Run `node --test tests/geometry.test.js` to compare the incremental
and synchronous geometry at all four detail levels.

The [8 kHz run](https://github.com/konard/voice-simulator/actions/runs/52130700287)
found first stability in all six engine and preset combinations at
4.52–7.02 seconds. Both male sessions resumed refinement. Reproduce
with `node experiments/issue-83-tracking.mjs js 3`. At 11.5 and 16.5 s,
the male tract estimates differed from the tracked length by +0.278
and −0.343 cm. Both crossed the 0.27 cm threshold. They were counted as
persistent drift despite the reversal. Tracking now requires a consistent
direction on one parameter. The three local sessions first stabilized
at 6.5, 4.5 and 7.0 seconds and all finished stable. The regression in
[voice-session.test.js](../../tests/voice-session.test.js) also checks
that a sustained pitch shift still triggers refinement.

The [repeat on one core](https://github.com/konard/voice-simulator/actions/runs/52141731638)
at `7b2caec9` used `suite=lowest` and `lowest-row=session` in
`heavy.yml`. All six sessions finished stable. Peak RSS was 125.08 MB
for JS and 127.50 MB for Rust. Recorded times in `lowest-settings.json`
are seconds of input until first stability.

| Engine | Male | Female | Child | CPU seconds per audio second |
| --- | ---: | ---: | ---: | ---: |
| JS | 6.52 | 4.54 | 7.02 | 0.1158 |
| Rust | 6.52 | 4.52 | 7.00 | 0.1077 |

### Controlled modes (#194 and #198)

The [82-render table](issue-83-modes.md) measures each tune, accent
and expression preset along with stress, tones, voice qualities and
changes in effort. The last column records the returned marks, including
incorrect and missing ones. It uses known alignment. For example, the
echo question returned the ordinary yes/no mark. The listener returned
no name for the tender or confident examples. Recognition of a broad
sentence type cannot distinguish every intonation preset.

Run `node --test --test-concurrency=1 tests/recognition-{mode-integration,modes,prosody}.test.js`.
The Mandarin tone test recovered 140/150 at both minimal and 8 kHz.
Stress was correct on 75/80 English and 74/80 Russian words. The
sentence-type test recovered all 78 tested marks across four languages.
These controls use synthetic speech. Run
`node experiments/issue-83-ramps.mjs` to compare an effort ramp
against a step and a neutral control. The male pitch reached its
four-semitone floor with three words left and the linear rule missed
the diminuendo. Comparing against the bounded pitch rule with an
independent level check recovered both directions in all three voices.
Neither control produced a ramp. Some clips still produced extra
phonation labels.

## Gap table

The [published decisions](state-of-the-art.md) apply to the evaluation
commit. This table identifies the tests and later observations relevant
to every gap requested in [the PR conversation](https://github.com/konard/voice-simulator/pull/191#issuecomment-8123539597).
A successful measurement alone cannot certify quality.

| Issues | Evidence | Remaining limitation |
| --- | --- | --- |
| #192, #193, #213 | [Listening studies](listening/README.md) and [part B](state-of-the-art.md#part-b-listening-tests) include the four recording comparisons and paired naturalness decisions. | No screened responses. Recording similarity and superiority are undecided. |
| #194, #198 | [Controlled measurements](#controlled-modes-194-and-198). Run `node --test --test-concurrency=1 tests/{intonation,accents,effort,prosody,recognition-prosody,recognition-modes,recognition-mode-integration}.test.js`. [Pause probe](../../experiments/issue-83-breath.mjs) recovered 54/54 isolated sound names. The [real-recording run](https://github.com/konard/voice-simulator/actions/runs/46172293455) reported 55/100 correct arousal decisions, 10/100 emotion names and 1/24 false alarms on the golden set in `recognition-modes.md`. | Controlled modes and accents do not establish correct markup for every real speaking style. |
| #195 | [Solver controls](#solver-controls-195), [boundary tests](../../tests/surface-losses.test.js) and [six Dresden resonance comparisons](../PORTRAIT.md#checking-the-acoustic-fit). | Functional effects measured. Physical accuracy against human pressure measurements remains unknown. |
| #196, #199 | [Timed syllable checks](#syllable-alignment-196-and-199) and Chromium comparisons. | Correct for the measured display intervals. True acoustic boundaries lack independent labels. |
| #197, #214, #215 | [Part C](state-of-the-art.md#part-c-recognition-accuracy) covers PER, syllable errors, WER, CER and language ID. The pinned digital tests returned timed output on 288/288 clips and 140/144 switched pairs. They identified 124 single clips and zero pairs correctly. | Physical microphone coverage remains open. Mixed language and FLEURS accuracy miss their targets. |
| #200, #205, #216 | [Copy metrics](copy-synthesis.md), [24-recording run](https://github.com/konard/voice-simulator/actions/runs/46172406787) and [two-recording check](https://github.com/konard/voice-simulator/actions/runs/52137212678). Run `HEAVY_LIMIT=2 node --test --test-name-pattern='refinement helps' tests/heavy/copy-golden.test.js` for the bounded refinement search. Log spectral distance fell from 10.113 to 9.816 and 13.218 to 12.805 dB. | All 48 pinned copies missed at least one threshold and no listening results are available. |
| #201, #202, #204 | [Held-out evaluation](https://github.com/konard/voice-simulator/actions/runs/52136384288) measured motion and 14 edits in 60 synthetic phones. The fitted and default recognizers each made 356 edits in 487 real phones from 14 held-out clips. In the [branch run](https://github.com/konard/voice-simulator/actions/runs/52137212678), the session detected the switch at 14 s and stabilized at 3 and 17.5 s. | Fitting did not reduce phone errors for these five recorded voices. In the [four-speaker recovery test](issue-83-session.md), all 12 estimates met the percentage limits. Three missed the uncertainty limit. |
| #203 | [Live sessions](#live-copy-and-stability-203) and the [offline session test](../../tests/heavy/copy-voice-session.test.js). | The six low-setting cases measure three synthetic voices. |
| #206–208 | [Automatic selection and startup](#automatic-engine-and-startup-benchmark-206208), [native bridge](../../tests/rust-render-job.test.js) and [browser check](../../experiments/issue-83-engines.mjs). | Tested locally with and without Wasm. Other devices and native binaries require platform-specific checks. |
| #209, #210, #218 | [Two architectures](issue-83-speed.md) at the same commit with app startup, device benchmark, ten tiers and 360 directed joins per runner. | Both passed the continuity gate. The x64 job missed four Rust speed gates. ARM64 missed two recognition gates. No physical phone or tablet measurements. |
| #211, #219, #229 | [Part A](state-of-the-art.md#part-a-objective-quality), [measurement inputs](evaluation.json) and the reproduction in step 3. | All 14 archived inputs match their SHA-256. The complete run exited 1. The PR timing comes from a separate revision. |
| #212, #217 | [Part B](state-of-the-art.md#part-b-listening-tests) and [part C](state-of-the-art.md#part-c-recognition-accuracy) include [three forms per language](https://github.com/konard/voice-simulator/actions/runs/52158858539), word error for English, Russian and Hindi, character error for Mandarin and [round-trip scoring](../../tests/heavy/roundtrip-sentences.test.js). | No human scores. All four telephone language rows contained text errors. |
| #220, #222, #224, #226 | English, Russian, Hindi and Mandarin each have ten recording ABX clips. | The Wilson upper bound and paired interval require screened native listeners. |
| #221, #223, #225, #227, #228 | The four sentence studies and seven-condition isolated-sound study have [manifests and commands](listening/README.md). | Missing npm baseline for sentences. Every positive lower bound needs real listener ratings. |

### Known voice recovery (#201 and #216)

Run `node --test --test-name-pattern='twenty seeded' tests/heavy/copy-voice-fit.test.js`.
The test fits each of 20 synthetic heads twice with a budget of 40
renders. Without a transcript, fitting the rate by rendering unrelated
words moved the median absolute relative error to 9.24% in the
[pinned run](https://github.com/konard/voice-simulator/actions/runs/46172406787).
Keeping the rate derived from the observed syllable nuclei and active
time reduced it to 6.04%, below the existing 8% gate.

| Median error | Transcript | No transcript |
| --- | ---: | ---: |
| Tract length | 0.66% | 1.82% |
| Pitch | 1.83% | 0.89% |
| Speech rate | 1.99% | 6.04% |
| Tenseness (absolute) | 0.034 | 0.052 |
| Breathiness (absolute) | 0.043 | 0.050 |

All 14 synthetic gates passed, including maximum tract-length error
(2.45% and 6.90%) and coverage within three standard deviations (20/20
for each mode). This uses a single English sentence. The multi-pass
session, natural recordings and blinded speaker comparisons have
separate tests.

### Language identification on recordings (#197, #214, #215)

The [lowest-settings run](https://github.com/konard/voice-simulator/actions/runs/52154944518)
at `23af1e85` stopped both engines at the 5 dB energy contrast check
inside a phrase. Reproduce with the steady tail test in
`tests/recognition-hmm.test.js`. A pause can isolate background sound
from the rest of an otherwise usable clip. Both batch entry points
now retry the intact recording once on this failure. The same contrast
gate remains active. Both benchmark runners score rejection as an empty
hypothesis, counting every reference phone and word as a deletion.
`tests/recognition-benchmark.test.js` also checks that invalid sample
rates still fail the run. Run Heavy checks with `suite=lowest` and
`lowest-row=recognition` to check the two sample rates on recordings.

The [complete matrix](https://github.com/konard/voice-simulator/actions/runs/52158225420)
at `5ba02ea8` passed 29 of 30 applicable cells with no input limit. All
seven memory checks passed, with a maximum of 190.15 MB for copy.
Across 127 recordings the JS run rejected none at either sample rate.
PER was 87.58% at 8 kHz and 86.93% at 16 kHz. The streaming transcripts
agreed with batch. The quality limit concerns degradation at 8 kHz.
Absolute error remains high. The copy cell failed on all three metrics
over 24 recordings. Both engines measured 4.4214 semitones RMS against
1.5, 212.3 ms against 30 and 44.9% phone agreement against 90%.
The workflow allows known misses. Its green status covers execution.

The [strict copy run](https://github.com/konard/voice-simulator/actions/runs/52161109665)
at `bd6e3af2` failed the same three limits. Run Heavy checks with
`suite=lowest` and `lowest-row=copy`. The JS and Rust artifacts agree on
all 24 per-clip measurements apart from CPU time. The largest timing
and pitch errors occur together on `zh-05` at 828.9 ms and 9.1344
semitones. The fitted score assigned the original language to 5/6
English, 3/6 Russian, 3/6 Hindi and 0/6 Mandarin clips. Re-recognizing
the copies produced 346 edits over 628 phones relative to the fitted
transcripts. These transcripts can themselves be wrong.

To check the two artifacts and see the errors in descending order, run
these commands in the downloaded artifact directory.

```sh
jq -s 'map(.cases | map(del(.seconds))) | .[0] == .[1]' lowest-settings/copy-{js,rust}.json
jq '.cases | sort_by(-.timingErrorMs)' lowest-settings/copy-js.json
```

The [aspiration comparison](https://github.com/konard/voice-simulator/actions/runs/52164609119)
at `16d29263` repeated the strict copy run. Both engines measured
3.8262 semitones, 218.3 ms and 45.22% agreement. All three still
failed. Ten of the eleven changed clips had lower pitch error. Timing
worsened on four, including en-02 (237.8 to 418.9 ms), ru-04 (131.3
to 377.9 ms) and hi-05 (203.8 to 431.2 ms). This timing metric uses a
second recognizer pass on the rendered audio. It differs from the DTW
alignment error.

The [timing comparison](https://github.com/konard/voice-simulator/actions/runs/52166538302)
at `f7a79e0c` repeated the same 24 recordings and thresholds. Comparing
syllable starts before accepting lower aspiration restored en-02 to
237.8 ms. The mean fell from 218.3 to 189.3 ms. Pitch error rose from
3.8262 to 3.8514 semitones. Agreement reached 45.86% with 340 edits on
628 phones. Both engines still missed all three targets. Run
`node experiments/issue-83-copy-errors.mjs en-02` to see the two
options and the chosen source.

To inspect the stages, use a local copy of the golden set and run

```sh
mkdir -p reports/copy-debug
SCORE_DIR=reports/copy-debug node experiments/issue-83-copy-errors.mjs zh-05
score=reports/copy-debug/zh-05-score.json
node experiments/issue-83-copy-source-check.mjs "$score" zh-05 3.25
node experiments/issue-83-copy-aspiration.mjs zh-05 "$score"
node experiments/issue-83-whisper-evidence.mjs "$score"
```

At 3.25 s in zh-05 the input measured 335 Hz. With the same saved
controls, full aspiration amplitude gave a strong 336 Hz peak but
the pitch tracker selected a 95-sample period at 8 kHz (84 Hz).
A quarter of that noise amplitude yielded 335 Hz. The aligned pitch
error on this recording fell from 913 to 529 cents. The source probe
compares held controls, whereas the copier rematches gain for each
candidate. The last command reanalyzes word spans without the original
phone timings and includes a synthetic whisper control.

Run the Heavy checks workflow with `suite=recognition` and
`evaluation=true`. In `recognition-golden.json`, count the
`identified` and `complete` fields separately in `rows` and `switches`.
The [branch run](https://github.com/konard/voice-simulator/actions/runs/52140127135)
at `a11c6c3a` separates phrases at pauses in batch recognition. It
returned all timed fields for 288/288 single clips and 144/144 switches.
Each recording occurs in twelve settings, including 8 kHz, 16 kHz,
three recognition levels and both batch and 20 ms streaming input.

| Primary language | Correct | Trials |
| --- | ---: | ---: |
| English | 58 | 72 |
| Hindi | 32 | 72 |
| Russian | 37 | 72 |
| Mandarin | 0 | 72 |
| All single-language settings | 127 | 288 |
| Both languages of a constructed switch | 0 | 144 |

The regression in `tests/recognition-hmm.test.js` now returns “hello
world добрый день” for the synthesized example. Previously enabling
`profile` suppressed pause detection and changed the output to “hello
world b breed in”. The regression also checks that speech, timings and
word boundaries match with profiling and that both searches are timed. The recording pairs
use the first clip of each language in both directions. Even separately
these clips were rarely identified. To test whether the tone likelihood
normalization caused the bias, run
`node experiments/issue-83-tone-priors.mjs`. Subtracting the peak
instead of the log sum, or correcting for four equiprobable tones, left
the 8 kHz low batch result unchanged at 11/24 first language labels,
748 phone edits and 827 character edits. These alternatives remain
experimental.

Another possible cause is the low-cost decoder dropping a language
whose best path falls 120 log units behind. Run
`node --max-old-space-size=186 --max-semi-space-size=2 experiments/issue-83-language-scores.mjs`
to keep all four language searches alive while retaining each language's
own pruning. This probe uses the word decoder directly on whole clips,
without phrase splitting or text processing. Of six clips per language,
correct primary labels changed from 3 to 3 for English, 3 to 1 for
Russian, 4 to 2 for Hindi and 0 to 0 for Mandarin. The normal pruning
rule remains in place.

In a [separate synthetic check](../language-packs.md#with-english-as-a-second-candidate)
at `b946a111`, asking for English and a compact language together
recovered the exact words on 45/72 clips, up from 31/72. These inputs
were generated in one language at a time. They do not establish the
accuracy of automatic identification on recordings or language switches.

[French spelling context](../language-packs.md#spelling-from-context)
improved the same check to 48/72 without losing any earlier matches.
For #217, `node experiments/issue-83-homophones.mjs` asserts identical
IPA and sample values for four pairs of distinct texts at 8 kHz.
The audio alone cannot guarantee a unique original spelling. This
does not explain the other errors or change the zero-error criterion.

### Four-speaker session and four-recording copy (#200–205, #216)

The [whisper comparison](../COPY-SYNTHESIS.md#whisper-and-whispery-speech)
separates mistakes in tracking pitch from the subsequent loss of pitch
inside two partially whispered spans. Voicing error on en-02 fell by
10.9 percentage points. It remains above the 10% target.

The [limited run](https://github.com/konard/voice-simulator/actions/runs/52142157365)
at `bf740cbd` used `suite=copy` and `limit=4`. The parameter errors
below are percentages of the known synthetic value. The first and last
session events come from `copy-voice-session.json`. The custom voice
lost its fit during tracking.

| Speaker | Tract length | Pitch | Rate | Passes at end |
| --- | ---: | ---: | ---: | ---: |
| Male | 1.26 → 0.04 | 0.78 → 0.82 | 12.95 → 1.39 | 5 |
| Female | 1.42 → 0.24 | 0.97 → 1.40 | 27.86 → 22.93 | 4 |
| Child | 1.26 → 1.91 | 0.48 → 0.46 | 19.91 → 4.76 | 7 |
| Custom male | 3.84 → missing | 0.00 → missing | 5.56 → missing | 0 |

The [second run](https://github.com/konard/voice-simulator/actions/runs/52149579385)
at `f8690a97` retained all four fits. Eleven of twelve estimates met the
relative limits and nine fell within three jackknife standard errors.
The female speaker's rate error was 17.23%. Switching from male to female
at 12 seconds triggered a reset at 14.5 seconds. At convergence the new
pitch was 224.49 Hz against 216 Hz (3.93% error, limit 3%). Reproduce
both cases with `node experiments/issue-83-session-identity.mjs female switch`.

The [20-second test](issue-83-session.md) at `3ea514fe` checks timing
against the measured audio even if the joint acoustic change fails.
A missing measurement now keeps each jackknife fold’s prior estimate.
The female rate error fell to 1.14%. All 12 percentage limits passed.
The child’s tract length and the two male rates missed the independent
three-standard-error requirement. The switched session at `8a281bb8` reset at 14 s,
then stabilized at 17.5 s with pitch 221.27 Hz (2.44% error) and tract
length 14.65 cm (target 14.8 cm). Its early tempo estimate was still
low. These are separate checks from whole-session parameter recovery.

The session distance fell by at least 10% for each of four real English
recordings. The copy scores at medium and studio still missed quality
thresholds. Articulation refinement reduced log spectral distance on
three recordings and kept the original 11.973 dB on en-04. In a separate
four-head subset of the synthetic fit test, median pitch error with a
transcript was 10.08% against 2%. The full 20-head result above uses a
different sample size. See the [sustained voicing comparison](../COPY-SYNTHESIS.md#checking-sustained-voicing)
for subsequent measurements.

### Single-thread solver checks (#209, #210, #218)

The [paired runner report](issue-83-speed.md) at `2b7d5cd1` includes all
ten tiers and four multithreaded Rust rows per architecture. The
[x64 run](https://github.com/konard/voice-simulator/actions/runs/52149995313)
and [ARM64 run](https://github.com/konard/voice-simulator/actions/runs/52152443888)
each passed all 360 joins. The ARM64 runtime returned `unknown` for
the processor model. The x64 Rust to JS median time ratios were
1.023 at high, 1.045 at ultra, 1.041 at studio and 1.106 at reference.
The Rust first-call recognition RTF was 0.155 on x64 and 0.267 on ARM64
against 0.25. Both runs used the same phrase and seed. The performance
gate uses medians, while the tier table reports the fastest renders.

On ARM64, decoding a minute of English at high took 5.786 s with one
worker and 5.773 s with four. The default word decoder bypassed the
pool for every single-language recording. The pause regression in
`tests/recognition-pool.test.js` reproduces this with two phrases over
12 seconds. Run Heavy checks with `suite=recognition-performance` and
`recognition-runner=ubuntu-24.04-arm` to measure the speedup and check
byte-identical CLI JSON at both thread counts.

In the [repeat run](https://github.com/konard/voice-simulator/actions/runs/52159272325)
at `61c69059` on four Neoverse-N2 cores, the one-worker median was 5.360 s
and the four-worker median was 2.621 s. All six SHA-256 digests of the
CLI output were identical in `performance-recognition-cli-scaling.json`.
The speedup of 2.05× cleared the 1.8× target. In the separate 8 kHz
single-core test Rust took 0.933 s for 3.723 s of speech (0.251 RTF).
JS took 0.883 s (0.237 RTF). The cold Rust target of 0.25 applies to
the x64 reference runner.

The [ten-tier run](https://github.com/konard/voice-simulator/actions/runs/52139550676)
at `90083968` used `suite=performance` and `evaluation=true` on one AMD
EPYC 9V74 runner. It completed all 360 joins with no missing audio or
sample steps over the threshold. Cold recognition RTF was 0.230 with
Rust and 0.227 with JS. App first sound took 0.401 seconds, benchmark
CPU time was 0.256 seconds and the longest slice was 0.145 seconds.
The Rust/JS single-thread time ratios still exceeded 1 for ultra
(1.053), studio (1.039) and reference (1.018).

Build scalar Wasm before and after `3631a832`, then run
`node --max-old-space-size=160 --stack-size=512 experiments/issue-82-validated-grid.mjs before.wasm after.wasm`.
Grouping links from one cell reduced the median of five local 10,000-step
runs from 275.91 to 206.54 ms. All 4,690 pressure values agreed bit for
bit. The Rust kernel test also compares repeated destinations, self-links,
partial ranges and both weighted and unweighted links to scalar scatter.
This isolated kernel measurement cannot certify end-to-end relative speed.

The [next run](https://github.com/konard/voice-simulator/actions/runs/52145603584)
used the same command at `3631a832` on an AMD EPYC 9V45. All 360 joins
passed. Cold recognition RTF was 0.185 with Rust and 0.177 with JS. First
sound took 0.355 seconds, the benchmark used 0.212 CPU seconds and its
longest slice took 0.123 seconds. Rust still took longer at high, ultra,
studio and reference. The median time ratios in `engine-parity.md` were
1.133, 1.182, 1.178 and 1.172 respectively. Machine differences prevent
attributing changes between these two runs solely to the kernel.

Run the same local comparison above with `3631a832` and `02af5519`.
Identifying groups of three outgoing links once at grid construction
instead of every step reduced the median from 223.92 to 187.00 ms.
The 4,690 pressures were identical. The cached groups exclude self-links
and split at changes in damping or conductance where the solver switches
between weighted links and open air.
