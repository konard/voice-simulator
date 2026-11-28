# Conditions for sota-naturalness-zh

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference | Golden fixture or registered source | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Public-domain or CC0 speaker | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-zh |
| anchor35 / anchor70 | listening-test.mjs | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Filtered reference | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-zh |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-zh |
| medium | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-zh |
| telephone | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-naturalness-zh |
| baseline | baseline | Pending tester supply | Pending tester supply | Pending tester supply |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | cmn | espeak-ng -v cmn -w "$output" -- "$text" |
