# Listen to one reader

Run from the repository root after installing dependencies. For new English
text, the example reads [the head](reader.json) and one small table of
frequency gains. The default uses the 16 kHz JavaScript waveguide.
Try `--resonances` to emphasize the first three vowel resonances with
[measured frequency targets](resonances.mjs). That mode adjusts the source,
renders at 24 kHz and resamples to 16 kHz before filtering. Try
`--phrasing` to add the [pitch contour](phrasing.mjs) fitted to six
passages by this reader and the [frequency response](phrased-phones.json)
measured with that pitch contour. To compare it with the head alone, use the
ordinary CLI.

```sh
mkdir -p experiments/out/230
out=experiments/out/230
text='It would once again carry a boilerplate Apollo Command and Service Module.'
node examples/issue-230/say.mjs "$out/reader.wav" "$text"
node examples/issue-230/say.mjs --resonances "$out/resonances.wav" "$text"
node examples/issue-230/say.mjs --phrasing "$out/phrasing.wav" "$text"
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
voice and three text-only simulations with a recording and two filtered
anchors. A separate ABX trial checks whether the guided 1.5 s copy and
the original can be told apart. The test shuffles conditions and matches
RMS level. No listener results are bundled. The project requires at least
eight listeners after screening to support a claim.

For consenting participants' downloaded files in `results/`, run

```sh
node scripts/listening-test.mjs analyze results/*.json --config "$out/config.js"
```
