# Cycle balance and spectral detail

A single periodic glottal source already excites a series of harmonics. Adding
unrelated frequencies would change the pitch structure. Instead, we checked
whether the source represents the derivative of a periodic airflow. In steady
conditions that derivative must integrate to zero over a period, even when the
mean flow through an open gap is positive.

## Pulse calculation

The simulator retains the one-parameter Rd mapping of the Liljencrants–Fant
(LF) model. [Perrotin, Feugère and d’Alessandro](https://doi.org/10.1121/10.0005879)
compare LF and two filter realizations with listener tests. They report that
matching the perceived voice quality between models can require shifting Rd.
This cautions against equating numerical accuracy with listener preference.

With unit period and negative peak −1, write d = 1 − te and
δ = 1 − exp(−εd). The return derivative is
(exp(−εd) − exp(−ε(t − te))) / δ. Its initial slope is ε/δ.
Setting ε = 1/ta as before overestimates the slope when the tail is short.
Solve ε ta = δ for its positive root. The return area R is
−1/ε + d exp(−εd)/δ.

The opening derivative is an exponentially weighted sine normalized to meet
the return at te. Its exact integral, plus R, gives this equation after
multiplying by α² + ω².

```text
ω (cos(ω te) − exp(−α te)) / sin(ω te) − α + R (α² + ω²) = 0
```

Both engines take six Newton steps for ε from 1/ta and eight for α from zero
when building a pulse. This fixed work is per period. The sample loop, saved
state, random draws and settings stay unchanged. The JS inverse filter builds
its reference spectra from the same function. Rendered samples change.

## Measurements

Run `node experiments/issue-232-pulse.mjs`. The baseline uses the same script
with `src/acoustics/glottis.js` from commit `320916c6`. We sampled 65,536
midpoints per cycle with breathiness 0.2. Mean values are fractions of the
unit peak. H1−H2 is the amplitude ratio in dB of the first two Fourier bins
of the derivative before any vocal tract, noise or radiation.

| Tenseness | Old mean |  New mean | Old H1−H2 | New H1−H2 |
| --------- | -------: | --------: | --------: | --------: |
| 0.9       |  0.01042 |   2.27e−9 |     −3.64 |     −3.98 |
| 0.8       |  0.01129 |  −1.06e−9 |     −0.62 |     −0.86 |
| 0.6       |  0.00511 | −1.19e−10 |      6.32 |      6.16 |
| 0.4       | −0.00651 |  3.03e−11 |     11.42 |     11.97 |
| 0.2       | −0.02228 | −5.18e−11 |     14.52 |     16.70 |
| 0.1       | −0.03224 |  4.64e−11 |     15.87 |     19.29 |

At tenseness 0.1 the return slope was 1.203 times the requested slope.
Tests in both languages check a ratio of one within 1e−12 and mean magnitude
below 1e−8 over 25 settings spanning Rd 0.3–2.7. Finite sampling at actual
audio rates, jitter and changing controls can still introduce residual DC.

## Tissue boundary

[Ishizaka, French and Flanagan](https://doi.org/10.1109/TASSP.1975.1162701)
measured vocal tract wall impedance. The existing model uses a lumped
mass, damper and spring per wall area. Its frequency-domain admittance
S / (b + j(ωm − k/ω)) previously produced an undefined imaginary part at
zero frequency. A spring under static pressure reaches a displacement with
zero velocity. The JS analytical helper now gives zero flow there, or S/b
when the spring is absent. The time-domain waveguides have no division by
frequency and need no corresponding special case. Tests check the static
limits and positive dissipation at six frequencies from 1 Hz to 8 kHz.

These checks isolate physical constraints. They do not establish a naturalness
score, identify tissue constants for a particular speaker, resolve spatially
varying tissue mechanics or recover unique head geometry. A next comparison
would pair synchronized airflow and microphone recordings with blinded
listening tests across pitch, phonation and voice presets.
