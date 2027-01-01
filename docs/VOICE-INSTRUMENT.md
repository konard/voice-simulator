# Voice instrument

Choose a head, then open **Voice instrument**. Singing, vocal percussion and
creature exercises all use that head and the current acoustic settings. The
speech panel’s audio export saves the last rendered take, including an
audition if you played one after the score. The copy permission controls
also apply to the instrument.

## Play and edit

Choose **Clear**, turn on **Add played notes to score**, then press the
on-screen keys and pads. The selected vowel is saved with each keyboard
note. The rest button always inserts a rest. The IPA charts audition vowels
and consonants without writing to the score. Choose a vowel to hear each
consonant between two instances of that vowel.

The step sequencer can replace a step with a percussion sound, a creature
call or a rest. Choose × to delete a step. You can also edit the score as
text, with spaces between steps. Copy that text to keep your work before
loading a different exercise or leaving the page.

| Step                   | Sound                                              |
| ---------------------- | -------------------------------------------------- |
| `D4`                   | Sing the currently selected vowel for half a beat  |
| `F#3/lu:1!`            | Sing /lu/ with an accent for one beat              |
| `kick`, `hat`, `snare` | Vocal percussion using /bʊ/, /ts/ and /kʃ/         |
| `growl`, `chirp`       | A rough descending /ʀɔ/ or an arched falsetto /wi/ |
| `-:2`                  | Rest for two beats                                 |

Use C2 through C♯5, writing sharps with `#`. Transposition must keep each
base pitch between 60 and 600 Hz. An IPA syllable may contain up to six
phones. Optional beat lengths are 0.25, 0.5, 0.75, 1, 1.5 and 2. Swing shifts
the midpoint of each beat while preserving beat boundaries. The editor
accepts up to 64 steps and 10 seconds per continuous rest. The simulator
can add a short preparation and release around the sequence.

**Connect MIDI** appears when the browser offers Web MIDI. After permission,
incoming note-on messages from the connected inputs trigger single steps
in the supported range. To add a device, disconnect and reconnect. The
instrument is monophonic. Each key plays a fixed step and interrupts the
previous take. Key release, sustain pedal, velocity and chord recording are
unsupported. Playback latency depends on the active solver.

## Synthesis API

Pass one note per IPA word. A timed IPA pause takes no note.

```js
import { synthesize } from 'voice-simulator';

const { samples, sampleRate, plan } = synthesize('ma (0.25) wi', {
  ipa: true,
  tier: 0,
  instrument: [
    { hz: 220, seconds: 0.5, style: 'sing', vibrato: 18 },
    { hz: 330, seconds: 0.25, style: 'chirp', gain: 0.7 },
  ],
});
```

The API accepts 1–128 notes with `seconds` from 0.05 to 8, `hz` from 60 to
600, optional `gain` from 0.1 to 1 and optional `vibrato` from 0 to 100
cents at 5.5 Hz. The default style is `sing`. Other styles use the pad names
above. The API keeps your IPA even for percussion. Choose appropriate
phones, as unvoiced sounds do not sustain a pitched tone.

Timing is assigned before the articulators approach their targets. Short
consonants leave the remaining duration to vowels. The planner then shapes
pitch, pressure, phonation and noise on the control frames shared by the
renderer and animation. Pitch values are targets and can differ from the
perceived pitch, especially for rough voices and the coupled fold solver.
These are stylized vocal gestures. No animal recordings or sampled drums
are used.
