# Rendering speech

## Quality tiers

| Audio tier   | Solver    | Detail        | Sample rate | Relative cost |
| ------------ | --------- | ------------- | ----------- | ------------- |
| `telephone`  | waveguide | 12 sections   | 8 kHz       | 0.56          |
| `narrowband` | waveguide | 16 sections   | 11.025 kHz  | 0.76          |
| `wideband`   | waveguide | 22 sections   | 16 kHz      | 0.95          |
| `minimal`    | waveguide | 22 sections   | 22.05 kHz   | 1             |
| `low`        | waveguide | 32 sections   | 32 kHz      | 1.6           |
| `medium`     | waveguide | 44 sections   | 48 kHz      | 2.6           |
| `high`       | fdtd3d    | 1 cm voxels   | 48 kHz      | 10            |
| `ultra`      | fdtd3d    | 0.6 cm voxels | 48 kHz      | 65            |
| `studio`     | fdtd3d    | 0.5 cm voxels | 48 kHz      | 105           |
| `reference`  | fdtd3d    | 0.4 cm voxels | 48 kHz      | 220           |

The 2D solver `fdtd2d` (`--solver fdtd2d`, `{ solver: 'fdtd2d' }`) is not a
tier: at 0.6 cm it renders in 0.43 times the time of `high`, but its 4 to
8 kHz band is further from the 3D solver than the waveguide's (13.22 against
10.20 dB, `experiments/issue-11-fdtd2d-compare.txt`). Like the 3D solver it
takes the burst transient of a stop through the plane of the noise source
without its DC: the burst of [t] is 4.37 dB above the peak of its frication,
against 4.92 dB in the waveguide
(`node experiments/issue-35-burst-solvers.mjs`).

The three narrow-band tiers below `minimal` low-pass the voice with an
eighth-order Butterworth filter at 3.4, 4.8 and 7 kHz (`bandLimit`), once at
the solver rate so nothing folds back at the low output rate and once at the
output rate so that the band above 1.1 times the limit is more than 70 dB
down, and update the tract about every
1.5 ms (`blockSize` 12, 16 and 24 samples). They keep F1 to F3 of the
48 kHz render, and `analyzeVoice` measures only F1 to F3 at 8 kHz. The
server renders them at their own rate when the request names no
`sampleRate`. `wideband` costs almost the same CPU time as `minimal`; it
exists for the 16 kHz output rate. Auto in the web app starts at `minimal`
(`BASE_AUDIO_LEVEL`) and falls back to the narrow-band tiers only when a
device cannot keep up.

`studio` is the default of the library, the CLI and the server
(`DEFAULT_AUDIO_TIER`): full 3D acoustics whose 0.5 cm cells resolve the
incisors, the piriform fossae, the vallecula and transverse modes well
above 5 kHz. It renders about 12 times slower than real time on a desktop
CPU. The web app starts in Auto: it benchmarks the tiers on the CPU, then
the 3D tiers above the CPU's choice on WebGPU, and uses the most detailed
tier whose load stays under 80%, so a fast GPU gets the 3D tiers and a laptop or phone the real-time waveguide.
The benchmark is silent, takes at most 1 s of CPU time in the worker and is cached per device ([docs/device-benchmark.md](device-benchmark.md)). Every tier stays in the menu;
when a slower one is chosen, the app renders ahead: it shows the progress
and starts playback as soon as the rest of the utterance is predicted to be
ready before the player reaches it, so the voice never breaks up. Choose
`--tier medium` (or `tier: 'medium'`) for the real-time 1D waveguide.

The 3D tiers also run on the GPU: give `synthesizeAsync`,
`renderPlanAsync` or `new Fdtd3d` a WebGPU `device` (`requestGpuDevice()`
finds one). One workgroup runs a whole chunk of steps per dispatch, so the
field stays on the GPU and only the output samples come back. The web app
uses WebGPU whenever the browser offers it (Acoustics → Simulation turns it
off) and says the utterance again on the CPU if the GPU fails; the audio
meter shows `studio · fdtd3d · GPU` or `studio · fdtd3d`.

The GPU solver is checked against the CPU kernel in CI: the Deno test jobs on
macOS and Windows run `tests/fdtd-gpu.test.js` with `REQUIRE_GPU=1`, so a
missing adapter fails the job, and suite `gpu` of the `Heavy checks` workflow
(`npm run test:heavy -- --suite gpu`, which needs Deno) runs a 20 000-step
comparison and the word `həˈloʊ` at tiers `high` and `ultra` on Linux through
Mesa's software adapter. The last report is
[docs/reports/gpu-solver.md](reports/gpu-solver.md).

The web app (`benchmarkDevice`) and `voice-simulator benchmark`
pick the most detailed tier whose measured load stays under 80%. On a
machine with WebGPU, the GPU is only tried for the 3D tiers above the CPU's
choice, so a slow integrated or software adapter never lowers it. The benchmark does not run tiers whose
load, predicted from the cheaper tier, is far above the target, and it stops
measuring a tier as soon as it is clearly too slow; the app remembers the result per device. `--quick` runs the app's benchmark and prints its CPU time. `voice-simulator benchmark` first renders the cheap tiers
for 0.5 s so the just-in-time compiler is warm, then reports the median of
`--repeats` (default 5) measurements of `--seconds` (default 0.3) per tier. While speaking,
the tier changes without a restart (issue 29): `StreamGovernor` steps down when
0.1 s of chunks load the CPU above 0.8 or the player runs dry, and one tier up
after 3 s of headroom; `AdaptiveStream` starts the new tier at the switch with
the old voice source state and crossfades over 25 ms at a matched level (`aː`
within 0.2 dB, `experiments/issue-29-switch-levels.txt`). Visual tiers
(mesh LOD 0-3, pressure-field points) are governed the same way from the
measured frame time.

## Voice source

`source: 'lf'` (`DEFAULT_SOURCE`, CLI `--source lf`) draws every glottal
pulse with the LF model (Fant, Liljencrants and Lin 1985) at the pitch of
the plan. `source: 'folds'` (CLI `--source folds`) simulates the vocal folds
instead: `VocalFolds` in
[`src/acoustics/folds.js`](../src/acoustics/folds.js) is the symmetric
two-mass model of Steinecke and Herzel (1995), a simplified form of
Ishizaka and Flanagan (1972), in cgs units at 44100 inner steps per second.
The air from the lungs pushes the lower mass of each fold apart, the folds
close again on their springs and collide, and the flow through the glottis
follows Bernoulli; the source is the derivative of that flow. Any other
value throws `Unknown source: <value>`.

The plan drives the folds with three channels: `lungPressure`
(`head.lungPressure * loudness ** (2 / 3)`, default 800 Pa), `adduction`
(0 open, 0.5 modal, 1 pressed; lower in breathy voice and `h`, 1 in a
glottal stop) and `foldTension` (the factor Q of Ishizaka and Flanagan).
`tensionForPitch(f0, lungPressure, head)` finds the tension for the pitch
of the plan from a table of simulated pitches, so the voice keeps its
intonation. The head parameters `lungPressure`, `foldLength`, `foldMass`,
`foldStiffness` and `foldDamping` (group `source`) set the larynx; the
presets give men 1.4 to 1.6 cm long folds, women 0.9 to 1.1 cm and children
0.6 to 0.8 cm (Titze 1989).

Measured with constant controls and no noise
([experiments/issue-11-folds.txt](../experiments/issue-11-folds.txt),
`node experiments/issue-11-folds.mjs`):

- the folds start by themselves above 125 Pa and reach 1 % of their
  amplitude at 800 Pa from 175 Pa (the phonation threshold; people need
  about 200 to 500 Pa, Titze 1988);
- the pitch at 800 Pa is 65.6, 147.5, 278.8 and 549.2 Hz for Q 0.5, 1, 2
  and 4;
- the open quotient falls from 0.88 to 0.56 and H1-H2 from 7.7 to 2.3 dB
  when the adduction rises from 0.3 to 0.9;
- doubling the pressure from 800 to 1600 Pa raises the level by 8.6 dB
  ([experiments/issue-33-folds-tests.txt](../experiments/issue-33-folds-tests.txt)).

The folds reach half of their steady amplitude 14 ms after the pressure is
on, and the flow is below 1 % of it 20 ms after the pressure is off. With
the CLI `match` of a rendered word the pitch of the folds is 2.5 % from
that of LF, and tier `medium` renders it as fast as LF
([experiments/issue-33-folds-match.txt](../experiments/issue-33-folds-match.txt),
[experiments/issue-33-folds-speed.txt](../experiments/issue-33-folds-speed.txt)).
LF stays the default and renders bit for bit as before.

With the folds, the glottal area that drives the turbulence noise (the air
flow of `src/acoustics/aerodynamics.js`) is the mean area of the folds
(`VocalFolds.meanArea`, three one-pole stages of 5 ms), so [h] and
aspiration open the glottis by the adduction of the plan, and the breath
noise of the folds grows with the source strength of that area. The stages
keep the cycles of the folds out of the burst transient, so the vowels of
the folds stay within 0.15 dB of their level before (ˈasa -17.91 dB, was
-18.03 dB; one stage of 10 ms cost 1.8 dB) while [h] gets 5.9 dB quieter
([experiments/issue-35-folds-airflow.txt](../experiments/issue-35-folds-airflow.txt),
`node experiments/issue-35-folds-airflow.mjs`).

### Source-tract interaction

`interaction: true` (CLI `--interaction`, `DEFAULT_INTERACTION = false`;
folds only, with `source: 'lf'` it throws
`Interaction needs source: 'folds'`) lets the glottal flow depend on the
sound pressure above and below the glottis (Titze 2008). The solver
reports the wave that arrives at the glottis (`glottalLoad()`, the glottal
end then reflects fully), `IncidentPressure` turns it back into a pressure
(a leaky integrator with a 20 Hz corner, `PRESSURE_CORNER`), and
`interactiveFlow(a, A_s, A_e, D)` in `src/acoustics/folds.js` solves the
flow from both pressures with the pressure coefficient
`GLOTTAL_PRESSURE_COEFFICIENT = 1.1`; the folds feel the same pressures.
`subglottal` (default: as `interaction`) adds the windpipe below the
glottis: `Subglottal` in
[`src/acoustics/subglottal.js`](../src/acoustics/subglottal.js), a
Kelly-Lochbaum line of 10 cm of 2.5 cm² and 8 cm that widens to 20 cm²
(`subglottalShape(head)`, both lengths scaled by `vocalTractLength / 16.5`
and the head parameter `subglottalLength`), stepped every second solver
step and ending in the radiation of its end area.

On static vowels at 120 Hz
([experiments/issue-11-interaction.txt](../experiments/issue-11-interaction.txt),
`node experiments/issue-11-interaction.mjs`) the pulse leans to the right
(skew 0.526 without, 0.659, 0.561 and 0.634 with interaction for [ɑ], [i]
and [u]), the first resonance leaves a ripple on the flow, and the windpipe
resonates at 626, 1485 and 2299 Hz with -3 dB bandwidths of about 200 to
300 Hz (`SUBGLOTTAL_LOSS = 7`). The ripple rings at 1175 Hz for [ɑ], the
first resonance of the tract with an open, absorbing glottal end (1208 Hz,
[experiments/issue-34-open-f1.txt](../experiments/issue-34-open-f1.txt)),
not at the F1 of the closed tract (815 Hz). `node bin/voice-simulator.js
say "Hello." --source folds --interaction` has a pitch of 122 Hz in
`voice-simulator match`, 126 Hz without `--interaction`. Without
interaction, every source and solver renders bit for bit as before
([experiments/issue-34-identity.txt](../experiments/issue-34-identity.txt)).

The checklist for making the folds with interaction the default, on tier
`medium`:

| Check                                                         | Result                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| tests of #33 and #34 pass                                     | the ripple of [ɑ] is 44 % above the 815 Hz F1 of the closed tract (the test allows 20 %); it passes against the open-glottis F1                                                                                                                                                            |
| audit sentence at most 35 % slower than LF                    | 1.13 to 1.30 times LF ([issue-34-interaction-speed.txt](../experiments/issue-34-interaction-speed.txt))                                                                                                                                                                                    |
| vowel tests of `tests/head-presets.test.js`                   | pitch and F2 pass; the spectral tilt of the child fails (H1*-H2* -51.7 dB, 2 to 7 asked), as the child preset does not voice with the folds ([issue-34-preset-vowels.txt](../experiments/issue-34-preset-vowels.txt), [issue-34-child-probe.txt](../experiments/issue-34-child-probe.txt)) |
| [aba] voices 40 ms into the closure, [apa] stops within 30 ms | 41.2 ms and 4.8 ms ([issue-34-closure-voicing.txt](../experiments/issue-34-closure-voicing.txt))                                                                                                                                                                                           |

So `DEFAULT_SOURCE` stays `'lf'` and `DEFAULT_INTERACTION` stays `false`.
