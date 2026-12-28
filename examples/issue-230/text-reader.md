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
for calibration. See [all measurements](../../dev/log/issues/230/pulls/231/data/voice-trials.log#L210-L232).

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

## Narration on unseen passages

Compare the first new [recording](../../dev/log/issues/230/pulls/231/data/LJ001-0101.wav)
with [articulation](../../dev/log/issues/230/pulls/231/data/LJ001-0101-articulated.wav)
and [narration](../../dev/log/issues/230/pulls/231/data/LJ001-0101-narrated.wav).
Listen for the breath after “fifty years”. The narrator continues through
“note” where both simulations pause. On the second passage I heard a
gap after “France” and an indistinct “pretension”. On the third, the break
after “forms” was closer. Both readers still sound metallic to me.

I chose the settings using LJ001-0005 through LJ001-0009. The articulated
voice moved just 18–44 cents in a typical 40 ms interval. The recordings
moved 44–99 cents. The first harmonic was also unusually weak relative to
the second. A gain correction of up to −5 dB below 400 Hz contributed to
that difference. The [narrated voice](articulation.mjs) restores some of
this energy, smooths gains across adjacent 125 Hz bands and uses the upper
resonances of /ð/ for /θ/. “Thin” is still easy to confuse with “fin”.

[The planner](phrasing.mjs) joins a short comma-delimited aside to its
neighbours. In each remaining stretch above 14 syllables it tries one
additional break before an auxiliary or preposition. The rule favours an
auxiliary within three syllables of the best midpoint. Pitch rises around
a vowel and falls just after it. Strong accents are separated by at least
450 ms within a phrase. Fold tension, larynx height and lung pressure
move with the pitch. The acoustic model runs in blocks of eight samples at
24 kHz. These values are design choices for one English reader.

I froze the reader at `c361d89f` and used **all three** consecutive
[Bookbot rows](https://huggingface.co/datasets/bookbot/ljspeech_phonemes)
100–102, including their published punctuation. I generated and hashed
the six WAVs by 23:19:48 UTC on 28 December 2026. The first recording
download started at 23:20:02 UTC. No recording or annotation from these
passages was used to render either version. This small test addresses
new text by the same speaker. It cannot establish speaker identity or
predict performance across voices.

| Mean over LJ001-0101 to LJ001-0103   | Articulated | Narrated |
| ------------------------------------ | ----------: | -------: |
| Absolute pitch movement error, cents |       48.70 |    22.74 |
| Absolute H1−H2 error, dB             |        1.16 |     0.64 |
| Log spectral distance, dB            |        8.82 |     8.37 |
| Mel cepstral distance                |       44.60 |    43.58 |
| Voicing decision error, %            |       17.12 |    15.32 |
| Aligned pitch RMSE, cents            |         509 |      539 |
| Aligned pitch correlation            |       0.179 |    0.104 |
| Timing RMS, ms                       |         150 |      158 |
| Relative waveform error              |       1.282 |    1.523 |

For pitch movement use the median absolute change in cents four pitch
hops apart (440 samples at 11,025 Hz), where both endpoints are voiced.
For H1−H2 use the estimated level difference between the first two
harmonics. Compare these summaries to the reference per passage before
averaging the absolute errors. The pitch _movement_ came closer on two
passages, but the alignment of individual accents got worse on average.
All three spectral distances improved and all three waveform errors rose.
The different levels, timing and phase all count in this last measure.

### Reproduce the comparison

The [archive](../../dev/log/issues/230/pulls/231/data/narration.tar.gz)
includes the transcripts and original hashes, the other two recordings
and both of their simulations, the new question, and the render and fetch
logs. Extract it before running the [experiment](../../experiments/issue-230-narration.mjs).
It renders all eight pairs before scoring any and checks the available
published WAVs byte for byte. Use `--render-only` to stop before opening
any audio file or `--trace` for times, pitch and levels on stderr.

```sh
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230/narration
mkdir -p "$out"
tar -xzf "$data/narration.tar.gz" -C "$out"
node examples/issue-230/say.mjs --narrated "$out/check.wav" 'Could Jane choose the thin blue book?'
cmp "$out/check.wav" "$out/transfer/new-narrated.wav"
node --max-old-space-size=160 experiments/issue-230-narration.mjs > "$out/results.log"
cmp "$out/results.log" "$data/narration.log"
```
