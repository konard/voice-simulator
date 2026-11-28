# Conditions for sota-intelligibility-en

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-en |
| telephone | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-en |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | en-us | espeak-ng -v en-us -w "$output" -- "$text" |
