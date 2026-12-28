# Voice sessions

`createVoiceSession` accepts clean mono speech from one speaker at a time. The
session recognises incoming chunks while estimating a [voice configuration](VOICE-PARAMETERS.md).
`copyVoice` runs the same session offline with a window the length of the
recording and an iteration limit of 12 refinements. It fits once the whole
recording is available. A short clip needs at least half a second of
voiced speech unless you set `minVoiced` explicitly. More audio is useful
for stable pitch and formant estimates. Streaming sessions still start
at two voiced seconds by default.

With no seed voice, the first offline refinement also tries a simplex
search of up to 24 renders on the same acoustic statistics. It compares
that result and the phone-based estimate by their render-back distance.
If too few reliable phones are available, the recording can still
improve the initial head via the acoustic search. It cannot reach
stability until the phoneme evidence meets the same minimum as a live
reading. A shorter distance measures agreement of the chosen features. A blind
test is needed to assess speaker similarity.

```js
import { copyVoice, createVoiceSession } from 'voice-simulator';

const session = createVoiceSession({ sampleRate, languages: ['en'] });
session.on('voice', ({ voice, uncertainty, converged }) => {
  console.log({ voice, uncertainty, converged });
});
session.on('final', ({ text, voice }) => console.log(text, voice));
for (const chunk of monoChunks) session.push(chunk);
const recognition = session.flush();
if (session.voice) {
  const spoken = session.speak('Hello.', { tier: 'minimal', seed: 1 });
}

const copied = copyVoice(samples, sampleRate, { languages: ['en'] });
```

Each chunk is a `Float32Array`. Call `reset()` before starting a new input.
`speak` uses the most recent voice and throws `No voice yet` before the first
voice event. The voice is a serializable voice file. The first fit and inversion
can publish provisional estimates. In the standard path, `converged` becomes
true when both the parameters and the IPA reading settle, and `uncertainty`
gives one jackknife standard error per parameter. `history` contains the pass
number, state, objective distance, normalised parameter changes and IPA
reading. A speaker change starts a new history. `partial` and `syllable` have
the recognizer's event shapes. Each `final` event includes the current voice,
and `flush` returns the aggregate recognition result with that voice.
Flushing finishes already queued work even if background work was paused.

| Option            | Default                    | Meaning                                                  |
| ----------------- | -------------------------- | -------------------------------------------------------- |
| `sampleRate`      | Required                   | Rate of the input chunks in Hz                           |
| `languages`       | `['en', 'ru', 'hi', 'zh']` | Candidate recognition languages                          |
| `preset`          | `'auto'`                   | Initial speaker preset selection                         |
| `voice`           | None                       | Seed voice to start inversion without the first fit      |
| `minVoiced`       | 2                          | Initial voiced seconds before fitting                    |
| `window`          | 20                         | Seconds of input audio kept                              |
| `tolerance`       | 0.02                       | Maximum change relative to a parameter's range           |
| `stablePasses`    | 2                          | Consecutive unchanged refinements for convergence        |
| `maxIterations`   | 8                          | Refinements before waiting for 5 more voiced seconds     |
| `halfLife`        | 30                         | Voiced seconds for stable estimates to lose half weight  |
| `driftFactor`     | 1.5                        | Recent distance relative to convergence before refitting |
| `realtime`        | `false`                    | Schedule pass generators behind the recognizer           |
| `backgroundShare` | 0.25                       | Background work share, assign 0 to pause fits            |
| `level`           | `'auto'`                   | Recognition level                                        |
| `schedule`        | `setTimeout(fn, 0)`        | Schedule a background callback                           |

```mermaid
stateDiagram-v2
    [*] --> collecting
    collecting --> fitting: enough voiced audio
    collecting --> inverting: enough voiced audio with seed voice
    fitting --> collecting: fit failed
    fitting --> inverting: first fit
    inverting --> inverting: more audio for a confident reading
    inverting --> refining: ten confident phones and three vowels
    refining --> refining: re-fit and read IPA
    refining --> stable: unchanged parameters and IPA
    stable --> refining: drift
    stable --> collecting: speaker change
```

Standard refinement measures the middle half of confident phones. It uses vowel formants
for tract length, stressed vowel frames for source parameters and planned
durations for speech rate. In stable sessions, each new set of phone
durations updates the speaking rate. The exponential weights are
normalised over the voiced time recorded so far. For example, after two
seconds of voicing, the first second carries nearly half the weight at
the default 30-second half-life. The first measurement uses aligned
phones even if the initial acoustic check rejected a rate change. It
only contributes to a proposal. The acoustic check still has to accept
a proposal before a pause can make it audible.

The standard session fits four additional heads at convergence, leaving
out every fourth eligible phone with a different starting index each
time. It carries those estimates forward with the same voiced-time
weights as the full estimate. The index continues across tracking
windows, skipping phones already counted. A speaker change or a new
convergence after drift starts a fresh set of estimates. The reported
standard error measures sensitivity to subsets of the observed phones.
Systematic errors in the transcription or acoustic model can still put
the true value outside three standard errors.

Vowel habits appear as
`voice.articulationOffsets`, keyed by IPA. `planUtterance` and `synthesize`
accept the same mapping. In `stable`, the recognizer applies parameter updates
when it detects a pause of at least 200 ms. A standard session keeps
the latest update that passed the acoustic check during a long phrase.
Real-time sessions limit work to one pending update per pause.

With `realtime: true`, 16 kHz microphone streams and 8 kHz streams at
`level: 'low'` or `'auto'` use the incremental word decoder. It limits
preview searches to the live vocabulary. Automatic and low levels keep
the bounded search at phrase boundaries. Explicit medium and high levels
at 16 kHz use the full vocabulary for the final reading.
The decoder uses timed phones
from the live reading for the confidence gate and emits aligned syllables at
phrase commits. The first fit estimates the voice source. Subsequent
refinements require fresh voiced evidence. When a worker receives several
seconds of input before its next slice, the fit processes the backlog in
separate intervals. Each accepted interval adds at least half a second of
voiced evidence. The `stablePasses` count uses the normalised
change in pitch and vocal tract length, and the same change is reported as
the refinement distance. Uncertainty comes from the pooled acoustic
statistics. Speaker tracking checks recent pitch and tract length and applies
smoothed updates at pauses. To resume refinement, two successive live
observations must exceed the drift limit in the same direction on the
same parameter. The separate speaker change detector uses formant spacing in
the recording to estimate tract length independently of the decoded vowels.
This avoids discarding a voice solely because the decoder chose different
words. In a standard session it takes the median of the available tract
estimates over the last three voiced seconds. A speaker change clears
that history. Pitch and tract thresholds remain four semitones and 8%.
To trace this decision and the rate proposals, pass a `profile`
callback and filter stage names beginning with `Speaker `. Profiling
is off by default. Run `node experiments/issue-83-session-identity.mjs custom`
to reproduce the single-speaker case. The last estimate fell to 15.77 cm
at 20 seconds after readings of 16.90 and 16.31 cm. Comparing it alone
with the fit of 17.35 cm used to reset the session.

The telephone session emits relative mode labels by default. Set
`includeModeLabels: true` to use synthesized voice references for expressive
labels such as named emotions. This takes additional foreground processing.
Set `includeModeLabels: false` to skip the mode classifier.

The recognizer's confidence gate can leave a session in `inverting` through
the end of input. The measured recovery results and reproduction commands are
in the [validation report](reports/issue-78-validation.md). The scheduler
yields between generator steps. Batch renders and phoneme reads can take
longer than one scheduling slice.
The `voicedSeconds` property reports the voiced duration for the current
speaker. The example app uses it to show progress toward the first fit.
Set `includeModeLabels: false` to keep timed recognition and skip the extra
reference renders used to classify expressive modes in live results.
`engine` (default `'js'`) renders the voice fits; the recognizer uses the
engine of the same name (default `'auto'`). The lowest-settings matrix
([report](reports/lowest-settings.md)) runs sessions with `'js'` and with
`'rust'` on one thread without SIMD.
