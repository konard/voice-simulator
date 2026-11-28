# Conditions for sota-naturalness-en

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference | Golden fixture or registered source | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Public-domain or CC0 speaker | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-en |
| anchor35 / anchor70 | listening-test.mjs | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Filtered reference | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-en |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-en |
| medium | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-en |
| telephone | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-en |
| baseline | baseline | Pending tester supply | Pending tester supply | Pending tester supply |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | en-us | espeak-ng -v en-us -w "$output" -- "$text" |
