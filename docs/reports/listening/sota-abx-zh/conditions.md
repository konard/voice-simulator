# Conditions for sota-abx-zh

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference | Golden fixture or registered source | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Public-domain or CC0 speaker | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-abx-zh |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Multi-pass fit to the reference (minVoiced 0.25 s) | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-abx-zh |
