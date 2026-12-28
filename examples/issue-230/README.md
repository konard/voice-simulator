# Listen to one reader

## Listen word by word

After checking out this revision, open [compare.html](compare.html) in a browser.
The page reads the repository's own files. You can also serve the repository
root on loopback and open `/examples/issue-230/compare.html`. Start quietly.
“Gone!” is much louder than the counting clip.

- Use **Play A then B** to hear “book” at 4.60 s. Switch its occurrence
  to 0.72 s or 0.89 s to hear the same reader earlier in a phrase.
  The third reading is also available in a [wind comparison](../../dev/log/issues/230/pulls/231/data/LJ001-0102-book-comparison.wav).
  Listen for the original, then the mixture, then the tube simulation.
  Choose **Pulse-driven tube** for any of the three readings. For the first
  two, **Fitted response** and the 3D controls are also available.
  The same menu offers full guided renders for Apollo, yellow fish,
  LJ001-0002 and LJ001-0009. Choose **Articulated** where available to
  hear an alternative from text alone. For LJ001-0009 and LJ001-0101 through
  LJ001-0103, choose **Narrated** to hear different breath groups and
  accents. Select “purpose” in LJ001-0009 to compare the timing. The B
  button shows the duration in the selected version. The measurement
  table always compares the original with the text-only baseline.
- Pick another recording, choose a phrase, then select a word or **Whole
  phrase**. Use the native audio controls to continue in context. Download
  saves the full file. [Desktop](../../dev/log/issues/230/pulls/231/data/player-after.png)
  and [phone-sized](../../dev/log/issues/230/pulls/231/data/player-mobile.png)
  views show the controls.
- The left audio is public speech. Every text-only example on the right
  uses one LJ reader, including on the children's lines. Timing on each
  side is independent. The [word boundaries](boundaries.txt) are listening
  estimates in centiseconds. They can include part of a neighbouring sound.
- The table reports unnormalized levels and median valid estimates over
  each interval. The track download includes every 10 ms estimate, even
  during pauses. Decompress it with `gzip -dc`. Each planned syllable
  lists IPA, start and end in milliseconds and stress. The [study](../../docs/case-studies/issue-230/README.md)
  explains the measurements and links to each catalogue.

## Reconstruct a recording

[Listen to the comparisons](../../docs/case-studies/issue-230/paths.md)
or use the [CLI options](../../docs/COPY-SYNTHESIS.md#offline-fitting-including-phase)
on a short recording that you have permission to copy. Start with a low
volume. The offline fitter uses information about the whole take.
Keep the score private and remove its `paths` before changing the voice,
engine, seed or score.

From the repository root with Node, jq, Python and system libsndfile,
these commands rebuild the guided comparisons. The archived pressure
inputs for “book”, “examination”, “modern” and Apollo hold the original
simulations fixed. The script runs the CLI afresh on yellow fish and the
ninth Bookbot passage, including score-only replay. It also regenerates
the controlled wind mixtures and copies. [Rows 12–263](../../dev/log/issues/230/pulls/231/data/background.log#L12-L263)
cover all 84 words up to 272 ms in the first eleven LJ passages at three wind levels.
They give relative error during speech before filtering, after filtering
and after driving the tube with at most four or five pulses per six samples.
The noise estimate uses a separate 128 ms prefix for these rows.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
mkdir -p "$out"
python3 experiments/issue-230-decode.py "$data/common_voice_en_18399610.mp3" "$out/yellow.wav"
python3 experiments/issue-230-decode.py "$data/common_voice_en_23802082.mp3" "$out/apollo.wav"
node experiments/issue-230-align.mjs
bash experiments/issue-230-replay.sh
cat "$out/paths.log" "$out/background.log"
for name in LJ001-0004-book-0.19-paths LJ001-0007-book-0.19-paths \
    known-paths LJ001-0002-paths apollo-paths LJ001-0009-paths yellow-paths \
    LJ001-0004-reduced LJ001-0007-reduced yellow-cleaner; do
  cmp "$out/$name.wav" "$data/$name.wav" || exit 1
done
node --test --test-concurrency=1 tests/copy-paths.test.js tests/copy-spectrum.test.js
```

For a single input, run the following. Only use `--noise-prefix-ms`
when the lead-in contains **no speech**. The marked interval supplies
the background estimate and the copier attenuates it.

```sh
node bin/voice-simulator.js copy "$out/yellow.wav" --engine js --tier wideband \
  --transcript "$(cat "$data/yellow.txt")" --languages en --noise-prefix-ms 400 \
  --voice examples/issue-230/reader.json --match-paths --score "$out/score.json" \
  --verbose -o "$out/copy.wav"
node bin/voice-simulator.js copy --engine js --from-score "$out/score.json" -o "$out/replay.wav"
cmp "$out/copy.wav" "$out/replay.wav"
```

To compare the fresh passage with the same text spoken independently,
use the anchored transcript and no input audio.

```sh
text=$(jq -r '.[0].text' "$data/bookbot-fresh.json")
node examples/issue-230/say.mjs --articulated "$out/check.wav" "$text"
cmp "$out/check.wav" "$data/LJ001-0009-articulated.wav"
node examples/issue-230/say.mjs --narrated "$out/check.wav" "$text"
cmp "$out/check.wav" "$data/LJ001-0009-narrated.wav"
node experiments/issue-230-annotate.mjs LJ001-0009
cmp "$out/annotated/LJ001-0009-fitted.wav" "$data/LJ001-0009-fitted.wav"
cmp "$out/annotated/LJ001-0009-narrated.wav" "$data/LJ001-0009-narrated.wav"
```

### Drive a tube with pulses

To hear the recording-guided tube, choose **Pulse-driven tube** under
**Simulation for B** for any “book” or any interval in
LJ001-0009 and LJ001-0102. The last passage uses five pulses per six
samples at most. The other examples use four.
The [experiment](../../docs/case-studies/issue-230/paths.md#can-a-tube-reproduce-a-word-without-a-fitted-output-response)
removes the fitted output response. A score uses the recording to set
the junction reflections and source pulses. Keep it private.

Run these commands from the repository root. They use the committed
inputs, including the two wind mixtures. The script fits the tube and a
straight tube separately at both pulse limits, replays all 60 scores
from JSON and measures the WAVs. Files ending in `-tube.wav` use at most
four pulses per six samples. The `-tube-5.wav` files allow a fifth.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
mkdir -p "$out"
node --max-old-space-size=145 experiments/issue-230-tube.mjs > "$out/tube.log"
for name in LJ001-0004-book-0.19 LJ001-0007-book-0.19 LJ001-0009; do
  cmp "$out/$name-tube.wav" "$data/$name-tube.wav" || exit 1
done
node --test --test-name-pattern='pulse|tube' tests/speech-annotations.test.js
```

For another short mono clip, pass the result of `decodeWav` to
[`fitTube`](tube.mjs), then pass its score to `renderTube`. The example
limits each fit to 12 seconds to bound the size of the banded matrices.
It returns 16 kHz audio. Use the default four-pulse cap, or pass
`{ limit: 5 }` as the second argument to `fitTube`. Set `straight: true`
to refit with the reflections disabled.

### Check every complete narrator recording

Run `node --max-old-space-size=180 experiments/issue-230-cohort.mjs` for
the first eleven recordings at both 16 and 8 kHz. Each line reports relative
error against the whole take at the corresponding rate. Only the transcript
is taken from the annotations. The experiment renders the score with
and without the fitted response, verifies byte-identical PCM replay
after JSON serialization, and reports any alignment warnings. See the
[measurements](../../dev/log/issues/230/pulls/231/data/copy-trials.log#L144-L166).

### Repeat on three later passages

Use `--transfer` to run each experiment on LJ001-0101 through LJ001-0103.
The [results](../../docs/case-studies/issue-230/paths.md#the-third-reading-of-book)
cover all three full recordings and every word up to 272 ms. The wind
command needs `yellow.wav` and `yellow-cleaner.wav` from the reconstruction
above. Its first eleven lines repeat the common controls. The remaining
81 rows give the results for the new words.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
node --max-old-space-size=165 experiments/issue-230-cohort.mjs --transfer
node --max-old-space-size=165 experiments/issue-230-tube.mjs --transfer
node --max-old-space-size=160 experiments/issue-230-background.mjs --compare --transfer
cmp "$out/LJ001-0102-book-comparison.wav" "$data/LJ001-0102-book-comparison.wav"
cmp "$out/LJ001-0102-tube-5.wav" "$data/LJ001-0102-tube-5.wav"
for id in LJ001-0101 LJ001-0102 LJ001-0103; do
  node experiments/issue-230-annotate.mjs "$id" || exit 1
  cmp "$out/annotated/$id-narrated.wav" "$data/$id-narrated.wav" || exit 1
  cmp "$out/annotated/$id-fitted.wav" "$data/$id-fitted.wav" || exit 1
done
```

### Listen blind to the five fitted takes

Run `node examples/issue-230/audition.mjs` and open
`experiments/out/230/guided/index.html`. The harness uses the two
3D words, the short excerpt, LJ001-0002 and LJ001-0009 in the
[comparison table](../../docs/case-studies/issue-230/paths.md).
It puts the reference on the same 16 kHz bandwidth as both renders
before matching RMS and preparing the listening files.

Five rating trials compare the dry and fitted versions with a hidden
reference and two filtered anchors. Five ABX trials ask whether X matches
A or B, using only the recording and fitted copy. Each listener hears
the conditions in randomized order. This exploratory study uses the
same performance for fitting and comparison. Keep its responses separate
from the text-only studies. Analyze consenting participants' private
downloads with the existing harness.

```sh
node scripts/listening-test.mjs analyze results/*.json --config experiments/out/230/guided/config.js
```

## Speak new text

Run from the repository root after installing dependencies. For new English
text, the example reads [the head](reader.json) and one small table of
frequency gains. The default uses the 16 kHz JavaScript waveguide.
Try `--resonances` to emphasize the first three vowel resonances with
[measured frequency targets](resonances.mjs). That mode adjusts the source,
renders at 24 kHz and resamples to 16 kHz before filtering. Try
`--phrasing` to add the [pitch contour](phrasing.mjs) fitted to six
passages by this reader and the [frequency response](phrased-phones.json)
measured with that pitch contour. With `--layers` the pitch contour stays
the same and the reader uses changing air pressure, a three-stage response
for each IPA target and a 20 cm studio microphone. Try
[`--articulated`](text-reader.md) for separate stop and frication envelopes.
Use [`--narrated`](text-reader.md#narration-on-unseen-passages) for different
breath groups and syllable accents. Both modes use text alone.
To compare with the head alone, use the ordinary CLI.

```sh
mkdir -p experiments/out/230
out=experiments/out/230
text='It would once again carry a boilerplate Apollo Command and Service Module.'
node examples/issue-230/say.mjs "$out/reader.wav" "$text"
node examples/issue-230/say.mjs --resonances "$out/resonances.wav" "$text"
node examples/issue-230/say.mjs --phrasing "$out/phrasing.wav" "$text"
node examples/issue-230/say.mjs --layers "$out/layers.wav" "$text"
node bin/voice-simulator.js say "$text" --lang en --tier wideband --engine js \
  --voice examples/issue-230/reader.json -o "$out/head.wav"
```

The [original table](phones.json) has 28 rows fitted on LJ037-0171.
The second has 35 rows fitted on six readings. Each contains 13 whole-dB gains.
The renderer looks up the planned IPA base, smooths over five frames and
interpolates between frequency centres in Hz. Unseen sounds have zero
correction. The [case study](../../docs/case-studies/issue-230/README.md)
reports the results on four separate passages and explains the limitations.

## Reproduce from the recordings

Use only audio you may copy. The [source clips](../../dev/log/issues/230/pulls/231/data)
are public domain or CC0. The MP3 helper needs Python 3 and libsndfile with
MP3 support. The other experiments work from WAV files.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
mkdir -p "$out"
python3 experiments/issue-230-decode.py "$data/common_voice_en_18399610.mp3" "$out/yellow.wav"
python3 experiments/issue-230-decode.py "$data/common_voice_en_23802082.mp3" "$out/apollo.wav"
node experiments/issue-230-tune.mjs
node experiments/issue-230-speech.mjs
node experiments/issue-230-response.mjs
node experiments/issue-230-phones.mjs --short
node experiments/issue-230-phones.mjs
node experiments/issue-230-expression.mjs
node experiments/issue-230-bookbot.mjs
node experiments/issue-230-resonances.mjs --sweep
node experiments/issue-230-resonances.mjs
node experiments/issue-230-contour.mjs
node experiments/issue-230-phrasing.mjs --sweep
node experiments/issue-230-phrasing.mjs --first
node experiments/issue-230-fit-phrasing.mjs
node experiments/issue-230-phrasing.mjs
node experiments/issue-230-refit.mjs
node experiments/issue-230-phrasing.mjs --refit
node experiments/issue-230-phrasing.mjs --held
node experiments/issue-230-copy.mjs
node experiments/issue-230-copy.mjs --known
node experiments/issue-230-copy.mjs --apollo
node experiments/issue-230-geometry.mjs
node experiments/issue-230-precision.mjs
```

The calibration scripts write candidates under `experiments/out/230`.
The comparisons always use the checked-in head, so running them cannot
silently replace the voice under test. In the `--held` log, `phrasing`
isolates the pitch change and `refit` is the full `say.mjs --phrasing`
example. Reproduce its shortest passage with the following commands.

```sh
node examples/issue-230/say.mjs --phrasing "$out/check.wav" 'has never been surpassed.'
cmp "$out/check.wav" "$data/LJ001-0008-refit.wav"
```

To reproduce the CPU solver tests,
first [build the Rust WebAssembly engine](../../docs/RUST-ENGINE.md).
The dense probe stops after 1,600 samples per grid.

```sh
node experiments/issue-230-pressure.mjs
node --max-old-space-size=304 --stack-size=768 experiments/issue-230-pressure.mjs --dense
node experiments/issue-230-solvers.mjs
node bin/voice-simulator.js copy "$data/LJ037-0171.wav" --tier wideband \
  --transcript "$(jq -r '.[0].text' "$data/speech.json")" --languages en \
  --voice examples/issue-230/reader.json --engine rust --match-spectrum \
  --json --score "$out/score.json" -o "$out/full.wav"
node bin/voice-simulator.js copy --from-score "$out/score.json" --engine rust -o "$out/replay.wav"
cmp "$out/full.wav" "$out/replay.wav"
```

The last command checks replay of the **simulation**. Compare the result with
LJ037-0171 separately. Removing `spectrum` from the JSON gives the unfiltered
score. Use the [copy guide](../../docs/COPY-SYNTHESIS.md) for the track format.

## Compare the physical layers and offline renders

With `data` and `out` as above, decode the remaining four references.
The first two lines are optional if using the archived files. The first
six LJ passages determine the envelope table. Inspect the new JSON under
`$out` before comparing it with the checked-in one.

```sh
node scripts/datasets.mjs fetch freesound-855590 freesound-573225 freesound-564396 librivox-aesop-en-22
node scripts/datasets.mjs verify freesound-855590 freesound-573225 freesound-564396 librivox-aesop-en-22
for id in 573225 564396 855590; do
  python3 experiments/issue-230-decode.py "$data/freesound-$id.mp3" "$out/$id.wav"
done
python3 experiments/issue-230-decode.py "$data/fables_01_22_aesop_64kb.mp3" "$out/librivox.wav"
node experiments/issue-230-preview.mjs 573225 564396 855590 librivox
node experiments/issue-230-timing.mjs
node experiments/issue-230-envelope.mjs
node experiments/issue-230-layers.mjs
for variant in breath envelope pulse dynamics repeat selected held; do
  node experiments/issue-230-layers.mjs "--$variant"
done
node experiments/issue-230-layers.mjs --selected --fitted
node experiments/issue-230-layers.mjs --held --fitted
node examples/issue-230/say.mjs --layers "$out/check.wav" 'has never been surpassed.'
cmp "$out/check.wav" "$data/LJ001-0008-fitted.wav"
node --max-old-space-size=280 experiments/issue-230-annotate.mjs
node experiments/issue-230-audit.mjs librivox words
node experiments/issue-230-audit.mjs LJ001-0004 4.6 5.06
node experiments/issue-230-transfer.mjs
```

The annotation builder writes to `$out/annotated`. The browser reads the
archived WAVs and the corresponding index and compressed tracks under
`$data/annotations`. The audit script writes separate WAVs for listening
with short gaps between words, or `audit.wav` for a single interval.

For a short **recording-guided** comparison, use a reference and a
time-aligned simulation. The second command verifies the example output.
The gain curves may reveal the words and voice of the input. Use only
recordings you may copy.

```sh
node examples/issue-230/match.mjs "$data/known-reference.wav" "$data/known-plain.wav" "$out/check.wav" 16
cmp "$out/check.wav" "$data/known-refine-16.wav"
node --max-old-space-size=220 experiments/issue-230-refine.mjs
```

The last command needs the decoded Apollo WAV. It reads the archived dry
simulations and repeats the measurement after each round. To regenerate
the dry inputs separately, build Wasm first. The dense renders take about
a minute each on the test CPU. Each input is capped at half a second.

```sh
for take in '' '--second'; do
  for grid in '' '--dense'; do
    node --max-old-space-size=304 --stack-size=768 experiments/issue-230-word.mjs "$take" "$grid"
  done
done
```

### Separate arrival time and spectrum

Run the short timing experiment directly on the archived 3D words.

```sh
node experiments/issue-230-delay.mjs
for id in LJ001-0004 LJ001-0007; do
  cmp "$out/$id-book-0.19-timed.wav" "$data/$id-book-0.19-timed.wav"
done
```

For another permitted pair of equal-length 16 kHz words up to 500 ms,
call `matchWord(reference, draft)` from [delay.mjs](delay.mjs) with
two decoded WAV objects. The result contains `samples`, `sampleRate`
and seven sets of delays in samples, each specified every 10 ms. These
use the reference during rendering. The word player retains the earlier
gain-only version as a control. Compare the new [final word](../../dev/log/issues/230/pulls/231/data/LJ001-0004-book-0.19-timed.wav)
and [word inside a phrase](../../dev/log/issues/230/pulls/231/data/LJ001-0007-book-0.19-timed.wav)
with [the measurements](../../dev/log/issues/230/pulls/231/data/copy-trials.log#L117-L143).

## Prepare a blind comparison

The [study](listening.json) uses the archived WAVs. Build a standalone
folder with the [existing listening test](../listening-test/README.md).

```sh
out=experiments/out/230/listen
mkdir -p "$out"
cp examples/listening-test/index.html examples/listening-test/app.js examples/listening-test/styles.css "$out"
node scripts/listening-test.mjs build --sentences examples/issue-230/listening.json --out "$out"
```

Open `index.html` from that folder. Three rating trials compare the stock
voice and four text-only simulations with a recording and two filtered
anchors. Two ABX trials compare the original 1.5 s recording with a single
guided pass and a 16-round refinement respectively. The test shuffles conditions and matches
RMS level. No listener results are bundled. The eight-listener floor of
the generic harness is too low for the project's recording comparison.

For consenting participants' downloaded files in `results/`, run

```sh
node scripts/listening-test.mjs analyze results/*.json --config "$out/config.js"
```

### Compare the text-only reader with ten recordings

Run these commands from the repository root.

```sh
node experiments/issue-230-repetitions.mjs
node examples/issue-230/evaluate.mjs
```

The first command compares repeated words and three-word sequences in
the LJ recordings. The second builds two standalone pages. Open
`experiments/out/230/abx/index.html` to match X to A or B and
`experiments/out/230/mushra/index.html` to rate naturalness. Both use
the ten full LJ pairs from the word player. Each render uses the spoken
text, including expanded numbers. No gain track from the target recording
enters these trials. Six passages informed calibration and four
(LJ001-0005 through LJ001-0008) did not. The trials measure this set
of passages only.

Use the [project listening protocol](../../docs/reports/listening/README.md)
with separate consenting pilot and main groups. Keep participants' files
private. For each study save downloads under a private directory such as
`$HOME/reader-results`, in `abx/pilot`, `abx/results`, `mushra/pilot` or
`mushra/results`. Do not pool these with the published project studies.

```sh
node examples/issue-230/evaluate.mjs "$HOME/reader-results"
```

The report validates each complete response and rejects duplicate listener
IDs within a study, including across the two stages. The IDs are random
per session. The host must keep participants distinct. Only native English
speakers using headphones who played every condition count. The rating
test also applies the project's hidden-reference screen. Run the report
after three qualifying pilots per study to get the minimum for the main
group, at least 20 per study. The rating pilot may raise the minimum.
Invite at least 24 or 120% of that number, whichever is larger.

`meetsCriterion` remains `null` until both stages of that study have
enough responses. For this comparison both tests must pass. The ABX
95% Wilson upper limit must be at most 0.60. The paired 95% bootstrap
interval for recording minus simulated naturalness must include zero.
These thresholds come from the [public evaluation](../../docs/reports/state-of-the-art.md#part-b-listening-tests).
They cannot establish 99% waveform agreement.

## Compare speaker identity across sentences

Use the three new passages from the [narration experiment](text-reader.md#narration-on-unseen-passages).
Build a standalone listening page from the repository root.

```sh
node examples/issue-230/audition.mjs --identity
```

Open `experiments/out/230/identity/index.html`. Listen to the reference
on every trial. Rate whether the same speaker reads each clip, from
0 (different) to 100 (same), regardless of the words or recording quality.
The reference button plays LJ001-0005, 0006 or 0007. The four randomized
clips all use the same new text from LJ001-0101, 0102 or 0103. They include
the actual narrator, the stock female preset and the articulated and
narrated readers. All pass through 16 kHz before conversion to 48 kHz
at −26 dBFS RMS. Keep the key and file names hidden from listeners.

Use the same consent, recruitment and screening process as above, with
separate `identity/pilot` and `identity/results` folders. The harness
counts plays of the four rated clips. The host must check that listeners
also play the reference. With only three trials, one rating below 90 for
the hidden narrator excludes a listener. Report the exclusion count
because this rule can favor listeners who recognize the narrator readily.

```sh
node examples/issue-230/evaluate.mjs --identity "$HOME/reader-results"
```

The report gives listener means and 95% bootstrap intervals in rating
points. The paired difference compares the narrator with the narrated
reader. This study is descriptive. `meetsCriterion` stays `null` since
a listener rating does not measure percent waveform agreement. Without
responses the list of ratings is empty.
