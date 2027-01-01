# Reading the playback monitor

The [issue screenshot](https://github.com/konard/voice-simulator/issues/232)
shows a gestural score, airway and fold diagrams, formants and articulator
readouts. The spectrum, spectrogram, vowel space and pitch displays also
draw on the modes of [Chimera](https://chimera.audio/). This implementation
uses the voice simulator's own plan and audio. Similar displays do not
establish that two simulators use the same acoustics or voice data.

Open the monitor, play a phrase and select **Choose views** to hide or show
each of nine panels. LF slowdown ranges from 50× to 500×. These choices
are local to the browser when storage is available. After playback, drag the
review slider to inspect a different point without resynthesizing or changing
the audio. The slider does not seek the player. Visual-only playback provides
a score and model geometry. Signal displays need audio.

## Timing and data sources

[Monitor.js](../../../examples/universal-app/src/components/Monitor.js)
reads the animation frame and the corresponding job from
[VoiceEngine](../../../examples/universal-app/src/engine/voice-engine.js).
It requests a refresh no more often than every 32 ms, so short events can
fall between refreshes. The displayed time follows the speech plan and ends
at its duration. Reverberation after the end of that plan is outside review.

Each independently synthesized phrase has its own plan. The score uses
global plan time, articulation uses local phrase time, and PCM reads add
the phrase's actual sample-aligned audio offset. This keeps trills and
short pauses aligned across independently rounded clips. See
[monitor-data.js](../../../examples/universal-app/src/components/monitor-data.js).
Stopping early can leave planned gestures beyond the available recording.
A missing audio window stays empty.

**Replay last take** plays completed PCM even after editing the text. The
phrase cache retains up to 128 clips or 64 MiB of sample and field data.
For a larger take some pressure data may be gone when the audio replays.
The engine preserves the recorded tier changes during replay. It keeps
consent-sensitive voice copies out of this shortcut.

| Display        | Plotted quantity and interpretation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Articulation   | The active segment supplies the IPA symbol. The plan supplies voicing, pitch target in Hz, lung pressure in Pa and lip rounding. The [tract model](../../../src/articulation/tract-shape.js) supplies incisor gap in cm, outlet area in cm² and the velum port. Voicing above 0.5 and a port over 0.001 cm² are displayed as voiced and open. These are controls and modeled dimensions.                                                                                                                                                                                                                                                               |
| Gestural score | Nine smoothed channels show lip constriction and rounding, tongue constriction, position and height, velum opening, voicing, aspiration and target F0. Position describes the constriction site along the tract. It is not an independent tongue-tip measurement. Pitch scales to the highest plotted target and the other lanes use a unit scale. The plot uses up to 640 points per lane and thins IPA labels to avoid overlap. Narrow events may disappear in long utterances.                                                                                                                                                                      |
| Vocal tract    | The oral profile follows the circular equivalent radius derived from section area, in glottis-to-lips order. The [tier-specific nasal profile](../../../examples/universal-app/src/viewer/tract-probe.js) uses the waveguide’s resampled sections and first-section port or the FDTD solver’s separate nasal branch and port. A dashed connection indicates closure. The tooth marker and velum junction use the model's section indices. The two horizontal axes fit the drawing independently. The length readout is a model control. In 3D the solver moves its source in whole cells. This 1D schematic omits the pressure field and tissue depth. |
| Vocal folds    | The active clip supplies the LF physics setting. The recorded job selects LF illustrations or two-mass controls. Replay keeps the original source. See the source-specific details below.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Output         | The waveform shows the last 40 ms of mono PCM in the job, shortened at the beginning and sampled at up to 2,048 display points. Peak and RMS use every sample in that window and are relative to full scale. F1–F3 are [LPC envelope peaks](../../../src/acoustics/analysis.js) for frames with planned voicing above 0.5, RMS above 0.00001 and at least 30 ms of sound. Missing values appear as dashes. This signal precedes playback volume and excludes the listener's microphone, loudspeaker and room.                                                                                                                                          |

## Vocal fold display

For the LF source, continuous physics selects the flow-balanced
[LF pulse](../../../src/acoustics/glottis.js). Classic physics uses the
legacy approximation. The panel identifies which pulse it illustrates.
It integrates one representative period in 96 steps, removes residual drift
and scales the curve to the [model’s mean opening](../../../src/acoustics/aerodynamics.js).
The estimate includes the glottal chink, breath control and aspiration.
The outlet is the active frication area plus the velum port. Whisper uses
the renderer's [oral constriction rule](../../../src/acoustics/whisper.js)
and accounts for stop closure and frication in the glottal opening.

Flow is a steady two-orifice estimate. Area and flow scales adjust
independently. The magnified animation advances from the pitch target
at the selected slowdown. Review approximates phase from the selected
instant. This illustration does not reconstruct the renderer's individual
cycles, jitter, pressure feedback or transient airflow from PCM.

For the [two-mass source](../../../src/acoustics/folds.js), playback does
not expose cycle samples. The panel shows adduction, the bounded tension
factor and the signed rest-area target calculated from adduction. A negative
target represents compression in the pressed posture. It is not a measured
negative opening. These controls follow the plan at normal speed. The LF
slowdown has no effect on them.

## Signal analysis

[AudioPlots.js](../../../examples/universal-app/src/components/AudioPlots.js)
shares [one analysis cache](../../../examples/universal-app/src/components/monitor-analysis.js)
among the four plots below. The newest column ends at the most recently
completed 40 ms interval. The rolling display holds at most 50 nonoverlapping
windows, covering two seconds. A seek fills recent columns first, processing
at most three new windows per update. The first 40 ms have no complete
analysis window. On a slow device a plot can lag the playhead during refill.
Changing jobs discards the prior history. Hiding both frequency plots skips
the FFT. Hiding pitch and vowel space skips pitch tracking.

- **Spectrum** uses a periodic Hann window on up to the last 4,096 samples
  of each interval. The [FFT](../../../src/recognition/fft.js) is zero padded
  to a power of two. The one-sided amplitude compensates for window gain and
  doubles positive frequencies except Nyquist. Each of 256 linear bands
  reports its largest bin between DC and the smaller of 8 kHz and Nyquist.
  The plot clips levels to −90 through 0 dBFS. Bin spacing and window
  leakage affect peaks. Zero padding does not resolve closer frequencies.
- **Spectrogram** uses the same bands with low frequencies at the bottom
  and the newest audio on the right. Blue through cyan to amber indicates
  increasing level. Blank columns indicate missing history. A 40 ms hop
  smooths brief transients.
- **Measured pitch** uses [YIN tracking](../../../src/metrics/pitch.js)
  on PCM, independently of the target F0. The display uses a logarithmic
  50–700 Hz axis. The estimator searches roughly 60–600 Hz. Gaps indicate
  missing audio, RMS at or below 0.00001 or a rejected periodicity estimate.
  Tones outside the search range, mixed sources and noisy speech can give
  octave errors or no estimate.
- **Vowel space** places recent LPC peaks from PCM frames with detected pitch
  on a reversed F2 axis (4,000 to 0 Hz) and a downward F1 axis (0 to
  1,500 Hz). The latest point is largest. Older points fade. Missing pairs
  and points outside the axes are omitted. The output panel can differ
  because it follows the exact cursor and gates on planned voicing. Peaks
  can track harmonics, especially at high pitch. The plot does not classify
  vowels, normalize for a speaker or establish a unique vocal tract shape.

## Checks and limits

[Monitor tests](../../../tests/universal-app-monitor.test.js) exercise PCM
boundaries and gaps, silence, multi-sentence review, finite gesture paths,
LF mode selection, mean fold area, two-mass control targets, breath and
constriction inputs, known-tone amplitude and pitch, axis mapping, discontinuities
and bounded history across forward and reverse seeks. Run them with
`node tests/universal-app-monitor.test.js`. A synthetic sine checks numerical
behavior only. Human listening, synchronized laryngeal imaging and reference
formant measurements would be needed to validate physical accuracy. These
panels are separate from the broadcast compositor. Their presence in the
workspace does not automatically include them in exported video.
