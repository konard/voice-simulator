# Reading new English text

Listen to “Could Jane choose the thin blue book?” in the
[existing reader](../../dev/log/issues/230/pulls/231/data/new-control.wav)
and the [articulated reader](../../dev/log/issues/230/pulls/231/data/new-articulated.wav).
This is a new question with no reference recording. It exercises both
English affricates, a dental fricative, and stops. The two readers take the
same text, voice parameters and pooled IPA table. Neither reads a target
waveform, per-sentence gains, measured timings or a pitch track.

```sh
node --max-old-space-size=192 examples/issue-230/say.mjs --layers control.wav 'Could Jane choose the thin blue book?'
node --max-old-space-size=192 examples/issue-230/say.mjs --articulated trial.wav 'Could Jane choose the thin blue book?'
```

The new mode is opt-in. The [implementation](articulation.mjs) uses the
existing IPA planner, glottal source and waveguide. The earlier envelope
lookup used the stop part of /t͡ʃ/ and /d͡ʒ/ across the whole affricate.
It also skipped /j/, /θ/ and /ʒ/ because the six calibration excerpts have
no corresponding profiles in [the table](envelopes.json).

- Use the planned split between stop and frication. Ordinary stop envelopes
  open over 18 ms toward the release. The overlapping filters still smooth
  this transition.
- Borrow the /i/, /f/ and /ʃ/ **spectral profiles** for /j/, /θ/ and /ʒ/
  respectively. Keep their original IPA gestures and source voicing. Reduce
  low-frequency energy for voiceless sounds and bring up the middle bands
  for /θ/. The /j/ glide rises in level.
- Give stressed vowels more energy, ease off toward the end and emphasize
  the first two [Hillenbrand formant centres](../../src/articulation/vowel-norms.js)
  where available. Increase pitch movement and articulation speed. These
  adjustments and the gain offsets are experimental controls. They preserve
  the planner's word times.

## What changed in the audio

In an informal listening check, the beginnings of “Jane”, “choose” and
“yellow” were easier to distinguish. “Thin” still sounded like “fin”.
The consonants at the ends of “book” and “lake” were weak. Compare the
stress on “never” in [the recording](../../dev/log/issues/230/pulls/231/data/LJ001-0008.wav),
[the control](../../dev/log/issues/230/pulls/231/data/LJ001-0008-fitted.wav)
and [the trial](../../dev/log/issues/230/pulls/231/data/LJ001-0008-articulated.wav).
The simulation still has a sustained buzz and much less variation in
emphasis. This check used known text and supplies no blind listener score.

The following are unweighted means over LJ001-0005 through LJ001-0008.
Those four passages were excluded from the original envelope table.
I compared variants on them and chose one for lower spectral distance
and improved balance. Treat these as **development results**. Each row
is an error, so smaller is better.

| Measurement                                       | Layers | Articulated |
| ------------------------------------------------- | -----: | ----------: |
| Mean absolute six-band balance error, dB          |  2.169 |       1.228 |
| Mean absolute pitch percentile error, Hz          |  43.54 |       31.62 |
| Absolute voiced fraction error, percentage points |  12.23 |       10.15 |
| Log spectral distance, dB                         |  9.555 |       9.054 |
| Mel cepstral distance                             |  43.44 |       43.52 |
| Aligned pitch RMSE, cents                         |    496 |         522 |
| Voicing decision error, %                         |  21.53 |       21.18 |
| Timing RMS, ms                                    |    136 |         130 |
| Relative waveform error                           |  1.121 |       1.159 |

The [comparison script](../../experiments/issue-230-articulation.mjs)
scores decoded WAVs. The first three rows describe whole recordings.
Band edges are 0, 250, 500, 1000, 2000, 4000 and 8000 Hz. Levels are
relative to total power. Pitch percentiles are 5, 50 and 95 over voiced
frames. The next five rows use the project's aligned recording comparison.
Pitch distribution improved even as the pitch of individual aligned frames
became less accurate. The last row divides the norm of the sample difference
by the reference norm, starting both at zero and padding the shorter one.
There is no evidence here for a 95% or 99% match.

The same voice also read both Common Voice sentences. On
[the yellow fish](../../dev/log/issues/230/pulls/231/data/yellow-articulated.wav)
spectral distance fell from 11.98 to 11.85 dB. On
[Apollo](../../dev/log/issues/230/pulls/231/data/Apollo-articulated.wav)
it rose from 9.34 to 9.62 dB. The speakers differ from the narrator used
for calibration. See [all measurements](../../dev/log/issues/230/pulls/231/data/articulation.log).

## Reproduce

From the repository root, use Python and system libsndfile for the two
Common Voice scoring inputs. The other recorded inputs are already WAVs.
The experiment verifies all six controls against the archived player WAVs
byte for byte. It uses the spoken expansion of 1455 and sentence-final
punctuation from the player. The comparison runs after rendering each pair.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
mkdir -p "$out"
python3 experiments/issue-230-decode.py "$data/common_voice_en_18399610.mp3" "$out/yellow.wav"
python3 experiments/issue-230-decode.py "$data/common_voice_en_23802082.mp3" "$out/apollo.wav"
node --max-old-space-size=192 tests/articulated-reader.test.js
node --max-old-space-size=192 experiments/issue-230-articulation.mjs > "$out/articulation.log"
for wav in "$out"/articulation/*-articulated.wav "$out"/articulation/new-control.wav; do
  cmp "$wav" "$data/$(basename "$wav")"
done
```
