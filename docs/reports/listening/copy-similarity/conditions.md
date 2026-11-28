# Conditions for copy-similarity

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference / original / anchor | Golden fixture | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | LibriVox reader | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build copy-similarity |
| copy / default | make-copy-stimuli.mjs | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Fitted / default physical voice | node scripts/make-copy-stimuli.mjs --engine js |
