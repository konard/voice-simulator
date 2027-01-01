# Articulator motion during playback

The utterance planner computes shared control frames for speech and the
viewer. At the default 200 Hz, each frame spans 5 ms. The old cascade updated
the second filter with the first filter's new value and averaged the input
over a window extending half a frame into the future. For a unit step at
100 ms and a 6 ms time constant it had already moved 0.15984 at 100 ms
and 0.45861 at 105 ms. A body initially at rest should have moved 0 and
0.20324 respectively. These numbers use the target after the planner's
intentional anticipatory shift. The numerical advance was additional.

In the studio, **Motion and pulse** defaults to **Continuous motion and balanced flow**.
The public synthesis and planning APIs opt in with `physics: 'continuous'`.
Their default `physics: 'classic'` preserves existing offline recordings,
recognizer fixtures and seeded output. Switching modes changes the plan and
invalidates clip reuse. Both modes share their plan with the viewer.

## Model

[Saltzman and Munhall (1989)](https://doi.org/10.1207/s15326969eco0104_2)
describe task dynamics for speech gestures.
[Birkholz et al. (2011)](https://doi.org/10.1109/TASL.2010.2091632)
model consonant–vowel articulator trajectories. One precedent for solving
the dynamics analytically and sampling afterwards is
[VocalTractLab's calcParamCurve](https://github.com/TUD-STKS/VocalTractLabBackend-dev/blob/main/src/VocalTractLabBackend/GesturalScore.cpp#L4336-L4420),
which uses a fifth-order system. Here we retain the existing second-order
model, configurable leads and time constants.

For a mass m, stiffness k and viscous coefficient c, the equation
m x″ + c x′ + k(x − r) = 0 is critically damped when c = 2√(mk).
With τ = √(m/k) and a ramp target r(t) = r₀ + bt, define h = Δt/τ,
v = τ x′, e = r₀ − x, E = exp(−h), I = hE, S = 1 − E − I and
R = h − 2 + 2E + I. The analytic update is

- x₁ = x + eS + vI + bτR
- v₁ = eI + v(E − I) + bτS

The solver splits at every target boundary and carries position and velocity
through the split. S is the unit step response. R is its integral in h.
For very small h, the ramp uses its Taylor expansion to avoid cancellation.
The explicit frame-averaged path remains available for other filter orders.

## Evidence and scope

Run `node --test tests/critical-motion.test.js tests/articulation.test.js tests/articulators.test.js`.
The new tests compare a closure, a 0.5 ms pulse and a ramp with analytic
responses. A planned /iʃaputa/ compares jaw, lip engagement, tongue location
and vowel height on the same time grid at 200 Hz and 1 kHz within 10⁻⁶.

The shared planner runs in JavaScript before either renderer. The viewer
and acoustic frame builder sample those same trajectories. Between frames
the sampler still interpolates linearly. Display refresh rate, downstream
mesh mapping and dropped frames can still affect perceived smoothness.
Critical damping models net resistance and inertia. It does not identify
individual tissue properties, model 3D contact or establish perceptual
realism. Measured articulator traces and listening tests would be needed
to recalibrate timing or quantify that improvement.

The old default lip engagement lead of 16.8 ms with the corrected solver
reduced the measured whispered /p/ versus /b/ burst difference to 2.3 dB
in `node experiments/issue-53-contrasts.mjs`. A 19 ms lead restored the
existing 3 dB regression criterion (3.3 dB in that probe). This is an
empirical timing adjustment for one voice and seed. It leaves the lip
time constant, explicit lead overrides and segment lengths unchanged.

Tongue constriction amount, area, location and width keep 1 ms of the
previous implicit advance, expressed in
seconds so that changing the control rate preserves the gesture. The female
16 kHz local-pitch probe in `tests/recognition-inverse-filter.test.js`
recovered 102 reliable frames out of 169 voiced frames with this lead,
versus 95/171 with no timing compensation. The phrase-final creak fixture
also passes. These fixtures informed the choice of lead and therefore do
not serve as independent validation on natural speech.
