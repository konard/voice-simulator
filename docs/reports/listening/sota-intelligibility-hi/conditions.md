# Conditions for sota-intelligibility-hi

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-hi |
| telephone | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-hi |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | hi | espeak-ng -v hi -w "$output" -- "$text" |
