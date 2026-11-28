# Public listening evaluation

This study measures speech naturalness, whether people can tell our speech from a real recording, speaker similarity in copied recordings, and word intelligibility. The [public report](../state-of-the-art.md) gives the evaluation commit and results. English, Russian, Hindi and Mandarin native speakers can volunteer for their language tests. Headphones are required. See [issue #83](https://github.com/konard/voice-simulator/issues/83) for study coordination.

## Preparing the studies

Each test directory keeps the sentence definitions and the tool, version, voice and command for each condition. A host builds trials with the [listening-test harness](../../../examples/listening-test/README.md). It randomises presentations by listener. Build all three English intelligibility forms, and assign consecutive volunteers to A, B and C in turn. Each volunteer hears every one of the 20 sentences in only one condition.

Pilot with three independent headphone listeners per test before opening recruitment. For MUSHRA, take the sample standard deviation of each paired condition difference across the three listener means. Use the largest observed spread to plan at least `ceil(((1.96 + 0.84) * sd / 10) ** 2)` completed listeners, with a minimum of 20. Invite at least 24 or 120% of the required number, rounded up. ABX targets ten trials per listener and 20 screened listeners. Use a separate pilot result directory before final recruitment.

Ask volunteers to use the harness's **Download results** button. The files record anonymous trials and the headphone and native-language answers. Intelligibility transcriptions are free text. Ask contributors to enter the words they hear, review the files for identifying text with their consent before publishing, and keep contact details out of the results directory.

## Publication

Sentence files, anonymous results, analysis and project stimulus hashes are released under the [Unlicense](../../../LICENSE). Keep the approved files as `sentences.json`, `results/*.json`, `report.md` and `stimuli.sha256` in the test directory. The English intelligibility rotation adds `sentences-b.json` and `sentences-c.json`.

A release ZIP may contain only audio synthesized by this project. The raw reference recordings and their filtered anchors, supplied audio from other synthesizers, the baseline rendered by the tester and optional neural yardstick audio stay with the tester. Keep all audio outside the Git repository. The project's stimuli can be regenerated from the sentence definitions with seed 1 and the evaluation revision.
