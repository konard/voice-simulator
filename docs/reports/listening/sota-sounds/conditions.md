# Conditions for sota-sounds

| Condition | Tool | Version | Voice | Command |
| --- | --- | --- | --- | --- |
| reference | Golden fixture or registered source | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Public-domain or CC0 speaker | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| studio | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| minimal | voice-simulator | 2089515a42880ea7f6fdc66c2d395bd3dd630e4d | Default physical voice | node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build sota-sounds |
| espeak-ng | eSpeak NG | 1.51 (Ubuntu 1.51+dfsg-12build1) | en-us, sustained IPA vowel | espeak-ng -v en-us -s 30 -w "$raw" "[[$text:]]" && ffmpeg -i "$raw" -af atempo=0.5,atempo=0.9 -ss 0.04 -t 1 -c:a pcm_s16le "$output" |
| klatt | KlattSyn (chdh) | klatt-syn@1.0.9, dsp-collection@1.0.0 | Cascade demo settings with vowel formants, impulsive source at 110 Hz | node experiments/issue-83-sound-comparators.mjs klatt "$klatt/dist/Klatt.js" "$text" "$output" |
| pink-trombone | Pink Trombone (dood.al/pinktrombone) | HTML SHA-256 94f92caa426e9e7bd928ab82c7d0d75d297e1090411867f62dd09081f4e1cec2 | Stock glottis at 110 Hz with fixed tongue and lip controls and pitch wobble off | node experiments/issue-83-sound-comparators.mjs pink-trombone "$pink" "$text" "$output" |
| vocaltractlab | VocalTractLab Backend (TUD-STKS) | df30392f18dc5e175b577c3ba734caaa65a3927f | JD3 modal voice at 110 Hz with the supplied vowel shapes | python3 experiments/issue-83-vocaltractlab.py "$vtl/lib/Release/libVocalTractLabApi.so" "$vtl/resources/JD3.speaker" "$text" "$raw" && ffmpeg -i "$raw" -ss 0.1 -t 1 -c:a pcm_s16le "$output" |
