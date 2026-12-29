# Engine parity: single-thread render times

Source: `f84278bbe6381b3023cdf065e6887d63f80e1619`,
[green performance run 52303554890](https://github.com/konard/voice-simulator/actions/runs/52303554890)
(7/7 test files), AMD EPYC 9V74, four runner cores.

Node v24.22.3, linux x64; seed 82; scalar wasm, one thread. Includes renderer construction, frame preparation and samples. Each engine warms once, then renders for at least 2 seconds and at least 3 runs; times are medians. Every feature and every tier.

| Kind | Feature or tier | Audio (s) | JS (s) | Rust (s) | Rust / JS | Runs JS / Rust |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| feature | solver.waveguide | 0.723 | 0.014400 | 0.008925 | 0.6198 | 134 / 219 |
| feature | solver.fdtd3d | 0.592 | 0.129889 | 0.122129 | 0.9403 | 16 / 16 |
| feature | solver.fdtd2d | 0.734 | 0.061887 | 0.041417 | 0.6692 | 32 / 48 |
| feature | source.lf | 0.723 | 0.016387 | 0.008810 | 0.5376 | 120 / 226 |
| feature | source.folds | 0.723 | 0.017065 | 0.008475 | 0.4966 | 116 / 235 |
| feature | source.tract-interaction | 0.723 | 0.020072 | 0.009247 | 0.4607 | 98 / 215 |
| feature | source.subglottal | 0.723 | 0.022053 | 0.010231 | 0.4639 | 90 / 195 |
| feature | noise.turbulence | 0.863 | 0.020574 | 0.010712 | 0.5207 | 97 / 186 |
| feature | losses.frequency | 0.723 | 0.017104 | 0.008821 | 0.5157 | 116 / 227 |
| feature | losses.surfaces | 0.592 | 0.013225 | 0.006286 | 0.4753 | 148 / 317 |
| feature | filters.output | 0.723 | 0.017211 | 0.008865 | 0.5151 | 115 / 225 |
| feature | radiation | 0.723 | 0.017245 | 0.008823 | 0.5117 | 116 / 225 |
| feature | listener.microphone | 0.723 | 0.017577 | 0.008869 | 0.5046 | 110 / 224 |
| feature | listener.room | 0.592 | 0.022556 | 0.009979 | 0.4424 | 88 / 199 |
| feature | mode.whisper | 0.862 | 0.021151 | 0.014525 | 0.6867 | 93 / 137 |
| feature | mode.phonation | 0.669 | 0.015450 | 0.009629 | 0.6233 | 128 / 207 |
| feature | mode.effort | 0.625 | 0.014790 | 0.006924 | 0.4682 | 135 / 288 |
| feature | articulators | 0.723 | 0.018278 | 0.009128 | 0.4994 | 107 / 218 |
| feature | tier.narrowband | 0.723 | 0.010629 | 0.006008 | 0.5652 | 185 / 327 |
| tier | tier.telephone | 1.622 | 0.024765 | 0.014914 | 0.6022 | 80 / 133 |
| tier | tier.narrowband | 1.622 | 0.031465 | 0.018053 | 0.5738 | 63 / 110 |
| tier | tier.wideband | 1.622 | 0.040680 | 0.021353 | 0.5249 | 49 / 93 |
| tier | tier.minimal | 1.622 | 0.039128 | 0.020947 | 0.5354 | 51 / 96 |
| tier | tier.low | 1.622 | 0.061068 | 0.034142 | 0.5591 | 33 / 59 |
| tier | tier.medium | 1.622 | 0.090643 | 0.048537 | 0.5355 | 23 / 41 |
| tier | tier.high | 1.622 | 0.776889 | 0.770688 | 0.9920 | 3 / 3 |
| tier | tier.ultra | 1.622 | 4.092705 | 4.055518 | 0.9909 | 3 / 3 |
| tier | tier.studio | 1.622 | 7.887904 | 7.538340 | 0.9557 | 3 / 3 |
| tier | tier.reference | 1.622 | 18.479972 | 17.214134 | 0.9315 | 3 / 3 |

Command: `npm run test:heavy -- --suite performance` (built wasm required).
