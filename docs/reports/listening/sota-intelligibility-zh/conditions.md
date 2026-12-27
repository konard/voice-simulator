# Conditions for sota-intelligibility-zh

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-zh |
| telephone | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-intelligibility-zh |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | cmn | espeak-ng -v cmn -w "$output" -- "$text" |
