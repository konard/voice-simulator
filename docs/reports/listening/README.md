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

To complete the ABX inputs, add an `abx` object to the source definitions. Each language key holds four excerpts, distinct from the golden recordings. Each excerpt has `id`, `text`, `dataset`, optional `file` (the full ID from `readDataset` when the dataset has more than one file), `start` and `end` in seconds. The `sounds` object uses `a`, `i`, `u`, `ama` and `asa` keys and the same excerpt fields, with `id` and `text` supplied by the script. Omit any isolated sound without a verified public-domain or CC0 recording. Review each transcript and timing against the source before adding it. FFmpeg cuts the selected references from the checksum-verified datasets. A one-second reference and its alternatives must all have exactly one second of samples.

Complete `conditions` in the source definitions with `tool`, `version`, `voice` and `command` for every outside synthesizer used. The current naturalness sets require `baseline` (the npm release recorded in [baseline-quality.json](../baseline-quality.json)) and `espeak-ng`. Optional `klatt`, `vocaltractlab` and `neural` conditions are added when their metadata is supplied. The isolated sounds use the four comparators listed in their conditions file. As of the evaluation setup, npm returned `E404` for `voice-simulator@0.11.31`, no additional ABX excerpts have been verified, and no isolated-sound excerpts have been verified. The current external condition inventory records the eSpeak NG renders.

Pilot with three independent headphone listeners per test before opening recruitment. For MUSHRA, take the sample standard deviation of each paired condition difference across the three listener means. Use the largest observed spread to plan at least `ceil(((1.96 + 0.84) * sd / 10) ** 2)` completed listeners, with a minimum of 20. Invite at least 24 or 120% of the required number, rounded up. ABX targets ten trials per listener and 20 screened listeners. Use a separate pilot result directory before final recruitment.

```sh
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --build sota-naturalness-en --pilot reports/private-pilot/sota-naturalness-en \
  > docs/reports/listening/sota-naturalness-en/pilot.json
```

Ask volunteers to use the harness's **Download results** button. The files record anonymous trials and the headphone and native-language answers. Intelligibility transcriptions are free text. Ask contributors to enter the words they hear, review the files for identifying text with their consent before publishing, and keep contact details out of the results directory.

## Publication

Sentence files, anonymous results, analysis and project stimulus hashes are released under the [Unlicense](../../../LICENSE). Keep the approved files as `sentences.json`, `results/*.json`, `report.md` and `stimuli.sha256` in the test directory. The English intelligibility rotation adds `sentences-b.json` and `sentences-c.json`.

A release ZIP may contain only audio synthesized by this project. The raw reference recordings and their filtered anchors, supplied audio from other synthesizers, the baseline rendered by the tester and optional neural yardstick audio stay with the tester. Keep all audio outside the Git repository. The project's stimuli can be regenerated from the sentence definitions with seed 1 and the evaluation revision.

```sh
node scripts/prepare-evaluation-listening.mjs --source ../voice-evaluation-main \
  --zip reports/voice-simulator-stimuli.zip
node scripts/state-of-the-art-report.mjs --heavy reports/heavy --readme README.md
gh release upload <release-tag> reports/voice-simulator-stimuli.zip
```
