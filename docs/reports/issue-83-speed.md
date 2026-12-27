# Synthesis and startup by runner architecture

Commit [2b7d5cd1](https://github.com/konard/voice-simulator/commit/2b7d5cd1a13ed3e5ec9964b369726869dedc4c47). The manual Heavy checks workflow ran `suite=performance` with `evaluation=true` on each architecture. Each row uses one job for all ten tiers, the app and the silent device benchmark. These hosted Linux machines do not measure phone or tablet hardware.

## Startup

Times are in seconds. The app ran on a single core. First sound and cold first sound come from the app row. CPU time and longest slice come from one call to benchmarkDevice.

| Architecture | CPU | Cores | Runtime | Run | First sound | Cold first sound | CPU time | Longest slice |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x64 | AMD EPYC 9V45 96-Core Processor | 4 | node 24.22.3 | [52149995313-1](https://github.com/konard/voice-simulator/actions/runs/52149995313) | 0.30300 | 0.63500 | 0.19256 | 0.10721 |
| arm64 | unknown | 4 | node 24.24.0 | [52152443888-1](https://github.com/konard/voice-simulator/actions/runs/52152443888) | 0.74400 | 1.40900 | 0.26869 | 0.15964 |

## Real-time factor

The phrase was “The quick brown fox jumps over the dog.” with seed 1. Each value is the fastest render time divided by audio duration. Values below 1 are faster than playback. JS and Rust use one thread. The 3D tiers also report multithreaded Rust.

| Tier | x64 JS | x64 Rust | x64 Rust MT | arm64 JS | arm64 Rust | arm64 Rust MT |
| --- | --- | --- | --- | --- | --- | --- |
| telephone | 0.01054 | 0.00763 | — | 0.01808 | 0.01475 | — |
| narrowband | 0.01224 | 0.00882 | — | 0.02194 | 0.01720 | — |
| wideband | 0.01536 | 0.01017 | — | 0.02756 | 0.02052 | — |
| minimal | 0.01502 | 0.00989 | — | 0.02709 | 0.02031 | — |
| low | 0.02324 | 0.01600 | — | 0.04169 | 0.03262 | — |
| medium | 0.03446 | 0.02264 | — | 0.06134 | 0.04610 | — |
| high | 0.33290 | 0.33505 | 0.33423 | 0.76400 | 0.62706 | 0.66775 |
| ultra | 1.76686 | 1.80318 | 1.80168 | 4.01655 | 3.74433 | 3.99984 |
| studio | 3.35785 | 3.42970 | 3.43897 | 7.62189 | 7.19656 | 7.72584 |
| reference | 7.77393 | 8.16020 | 8.20763 | 17.60524 | 16.45863 | 17.80555 |

## Reproduce

Download the artifacts from the linked runs and pass the two directories containing performance-tiers.json, app-evaluation.json and device-benchmark.json to `node experiments/issue-83-speed-report.mjs x64 arm64`.
