# Public listening evaluation

This study measures speech naturalness, whether people can tell our speech from a real recording, speaker similarity in copied recordings, and word intelligibility. The [public report](../state-of-the-art.md) gives the evaluation commit and results. English, Russian, Hindi and Mandarin native speakers can volunteer for their language tests. Headphones are required. See [issue #83](https://github.com/konard/voice-simulator/issues/83) for study coordination.

## Preparing the studies

Each test directory keeps the sentence definitions and the tool, version, voice and command for each condition. A host builds trials with the [listening-test harness](../../../examples/listening-test/README.md). It randomises presentations by listener. Build all three English intelligibility forms, and assign consecutive volunteers to A, B and C in turn. Each volunteer hears every one of the 20 sentences in only one condition.

Use a separate worktree for the pinned executable code and fixtures. Run the preparation script from this branch with that worktree as `--source`.

```sh
git worktree add --detach ../voice-evaluation-main 2089515a42880ea7f6fdc66c2d395bd3dd630e4d
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --define --picks docs/reports/listening/sources.json
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --build sota-intelligibility-en --assets reports/evaluation-assets
```

For each external condition, write the WAV at its `extra` path relative to `--assets`. The eSpeak NG commands are in [sources.json](sources.json). Use the sentence `text` for `$text` and the external WAV path for `$output`. The three intelligibility forms refer to the same 20 external WAVs. Each rendered form is a separate harness folder under `--out` (default `reports/evaluation-listening`).

Each recording ABX study uses six golden sentences and four approved clips from the CC0 Common Voice Corpus 22.0 test split. The transcript path, archive revision, byte range, checksum and licence are pinned in the [dataset registry](../../../datasets/registry.json). The downloader transfers the four individual recordings and the transcript index. FFmpeg converts each reference to 16 kHz mono PCM. The studio alternative reads the same transcript through a voice fitted to the reference with the #78 voice session. These short clips use `minVoiced: 0.25` seconds to begin fitting.

Each `abx` entry in the source definitions has `id`, `text`, `dataset` and optional `file` (the full ID from `readDataset` when a dataset has multiple files). For a cut from a longer recording, add `start` and `end` in seconds. The `sounds` object accepts `a`, `i`, `u`, `ama` and `asa` with the same source fields. The current isolated-sound study uses seconds 1–2 of three CC0 sustained vowels sung by antoinevg at 110 Hz. The source labels them A, E and U in English. We omitted `[ama]` and `[asa]` because we could not verify eligible reference recordings. Every vowel alternative has exactly one second of samples. [Freesound vowel pack](https://freesound.org/people/antoinevg/packs/20716/)

Complete `conditions` in the source definitions with `tool`, `version`, `voice` and `command` for every outside synthesizer used. The current naturalness sets require `baseline` (the npm release recorded in [baseline-quality.json](../baseline-quality.json)) and `espeak-ng`. Optional `klatt`, `vocaltractlab` and `neural` conditions are added when their metadata is supplied. npm returned `E404` for `voice-simulator@0.11.31`. Use `--project-only` with `--build sota-naturalness-<lang>` to render and hash the three project conditions while the baseline is unavailable. That command produces audio without a study configuration.

When the baseline release is available, render each sentence with the default physical voice at the studio tier. Use its `lang` and `text` for `$lang` and `$text`, save it to the `extra.baseline` path, and record the command in the condition metadata.

```sh
npm exec --yes --package=voice-simulator@0.11.31 -- \
  voice-simulator say --lang "$lang" --tier studio --seed 1 --out "$output" -- "$text"
```

To supply the isolated-sound comparisons, install eSpeak NG and FFmpeg locally. Install `klatt-syn@1.0.9` and `dsp-collection@1.0.0` in a separate npm directory and set `$klatt` to its `node_modules/klatt-syn` directory. Save the pinned Pink Trombone HTML to `$pink`. Check out the VocalTractLab Backend revision listed in the conditions file into `$vtl` and build its `VocalTractLabApi` target in release mode. On Linux the library appears at `$vtl/lib/Release/libVocalTractLabApi.so`. Set `$raw` to a temporary WAV path and run the four recorded commands for each `$text` in `a`, `i`, `u`. Then run `--build sota-sounds`. [Conditions and commands](sota-sounds/conditions.md)

Pilot with three independent headphone listeners per test before opening the full test. For MUSHRA, take the sample standard deviation of each paired condition difference across the three listener means. Use the largest observed spread to plan at least `ceil(((1.96 + 0.84) * sd / 10) ** 2)` completed listeners, with a minimum of 20. Invite at least 24 or 120% of the required number, rounded up. ABX targets ten trials per listener and 20 screened listeners. Use a separate pilot result directory before final recruitment.

```sh
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --build sota-naturalness-en --pilot reports/private-pilot/sota-naturalness-en \
  > docs/reports/listening/sota-naturalness-en/pilot.json
```

Ask volunteers to use the harness's **Download results** button. The files record anonymous trials and the headphone and native-language answers. Intelligibility transcriptions are free text. Ask contributors to enter the words they hear, review the files for identifying text with their consent before publishing, and keep contact details out of the results directory.

## Publication

Sentence files, anonymous results, analysis and project stimulus hashes are released under the [Unlicense](../../../LICENSE). Keep the approved files as `sentences.json`, `results/*.json`, `report.md` and `stimuli.sha256` in the test directory. The English intelligibility rotation adds `sentences-b.json` and `sentences-c.json`.

A release ZIP may contain only audio synthesized by this project. The raw reference recordings and their filtered anchors, supplied audio from other synthesizers, the baseline rendered by the tester and optional neural yardstick audio stay with the tester. Keep all audio outside the Git repository. The project's stimuli can be regenerated from the sentence definitions with seed 1 and the evaluation revision.

The evaluation release contains 190 WAVs. The SHA-256 of `voice-simulator-stimuli.zip` is `5225a22e82ca26352210297408d1a5d183b39725a9c86f6b18ec5fbf713d8988`. [Download the evaluation stimuli](https://github.com/konard/voice-simulator/releases/tag/evaluation-83)

```sh
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --zip reports/voice-simulator-stimuli.zip
node scripts/state-of-the-art-report.mjs --heavy reports/heavy --readme README.md
gh release upload <release-tag> reports/voice-simulator-stimuli.zip
```
