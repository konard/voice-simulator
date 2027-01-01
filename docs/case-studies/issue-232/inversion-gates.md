# Articulation recovery and render-back error

[Issue 65](https://github.com/konard/voice-simulator/issues/65) specifies four
synthetic accuracy checks. [PR 149](https://github.com/konard/voice-simulator/pull/149)
identified a mismatch between LPC observations of the combined source and
tract and analytical transfer functions in the codebook. Its
[waveguide experiment](../../../experiments/issue-65-waveguide-candidates.mjs)
matched rendered rows at four pitches. [Issue 150](https://github.com/konard/voice-simulator/issues/150)
and [PR 151](https://github.com/konard/voice-simulator/pull/151) separately
track the error on public-domain human voices.

## Change

Direct batch and fixed-lag inversion now default to `renderedSeeds: true`.
The host renders only the phonetic seed rows at the supplied head's nominal
pitch. For the default head this took 234 rows of a 5,000-row book. Each
60 ms steady waveguide render provides five overlapping windows at 25–45 ms.
For each candidate, take the minimum squared log-mel difference across those
windows after subtracting the mean difference to remove gain. Use bands up
to approximately 4 kHz to compare the same lower resonances across rates.
This is an observation cost. The evaluation metric remains unchanged.

A very quiet stop can remain marked as speech when its decay has high
autocorrelation. A centroid below 70 Hz following a drop over 25 dB in
20 ms and over 12 dB in the last hop, with fewer than 250 crossings per
second and centroid under 550 Hz just before the drop, suggests a lip seal.
The lattice then admits nearby lip closures for up to 25 ms while energy
continues to fall. This heuristic depends on the high-pass tail and can
confuse other attenuated sounds with lip closures. See
`node experiments/issue-232-stop-cues.mjs` for acoustic cues over 36
combinations of speaker, rate, vowel and consonant with a different seed.

Both engine paths consume the same host-prepared candidate lattice.
Viterbi search, smoothing and source estimation are unchanged. No phone,
timestamp or control from the original plan enters the estimator. The
rendered search excludes interpolated and random rows and bypasses the
analytical formant score. It assumes the usual front-end pre-emphasis.
Use `renderedSeeds: false` for the original full-table LPC/formant search.
The IPA decoder and budgeted copy refinement retain that choice. Whispers
retain their existing specialized search. The cache holds up to two analysis
configurations per codebook array and includes the full voice in its key.

## Unchanged tests

Run `node --test --test-concurrency=1 tests/recognition-inversion{,-seeds}.test.js`
in Bash. The original file passed 15 of 16 checks. An additional gain
invariance and fallback check at 11,025 Hz passed. Measurements below use
the same working tree before and after the candidate change.

| Check                                | Before         | After           | Required         |
| ------------------------------------ | -------------- | --------------- | ---------------- |
| Steady vowels, male and female       | 8/31, 8/31     | 31/31, 30/31    | ≥85% each        |
| Sentence height/backness RMS, 16 kHz | .333/.307      | .105/.082       | ≤.12/.15         |
| Sentence height/backness RMS, 8 kHz  | .346/.349      | .097/.098       | ≤.15/.20         |
| Lip amount in apa, ata, aka          | .000/.011/.000 | 1.000/.000/.000 | >.5 only for apa |
| Sentence MCD, 16 and 8 kHz           | 40.17/42.49 dB | 28.86/26.59 dB  | ≤5/6 dB          |

Stream agreement measured 99.61%. Warm inversion ran at 0.0104 and 0.0134
times audio duration at 16 and 8 kHz. The sentence render-back check still
fails. Recovered broad tongue positions alone leave substantial differences
in constriction, nasal coupling, timing and excitation.

## Human recording

`node experiments/issue-232-inversion.mjs` compares the first public-domain
LibriVox fixture, en-01, against both paths with the same default head,
pitch and formants. MCD fell from 60.551 to 57.603 dB. Inversion alone took
34 ms for the original path, 499 ms with initial seed rendering and 36 ms
with reuse. These are local timings for one 3.115 s recording.

The [historical report](../../reports/recognition-inversion.md) measured
60.749 dB with fitted heads across 24 recordings. The new single-item check
uses no fit. The full fitted benchmark has not been rerun. The 9 dB target
remains open. The next step is to evaluate continuous tract interpolation
and source refinement together with `node --test tests/heavy/recognition-inversion.test.js`
under the original metric and speaker grouping.
