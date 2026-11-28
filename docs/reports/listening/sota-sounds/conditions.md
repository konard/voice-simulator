# Conditions for sota-sounds

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference | Golden fixture or registered source | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Public-domain reader | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| anchor35 / anchor70 | listening-test.mjs | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Filtered reference | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| minimal | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| espeak-ng | espeak-ng | Pending tester supply | Pending tester supply | Pending tester supply |
| klatt | klatt | Pending tester supply | Pending tester supply | Pending tester supply |
| pink-trombone | pink-trombone | Pending tester supply | Pending tester supply | Pending tester supply |
| vocaltractlab | vocaltractlab | Pending tester supply | Pending tester supply | Pending tester supply |
