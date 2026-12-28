# Controlled speech modes

Reproduce with `node experiments/issue-83-modes.mjs` using the JS engine,
male preset, minimal tier, 12 dB headroom and seed 1. These 82
renders measure the acoustic effect of the speaking controls. RMS includes
silence. F0 is the median of frames with positive pitch. Rhythm is the
normalized pairwise variability index of the planned vowel durations.

The last column lists the distinct marks returned by prosody and mode
recognition using the known voice and aligned words and phones. A dash
means no explicit mark was returned. A mark can cover part of a phrase.
No accent classifier is involved. These readings do not establish that a
listener could identify the controls. The [verification table](issue-83-verification.md#gap-table)
also covers tests for tones, stress, pauses, laughter and breathing.

| Group | Input | Language | Seconds | RMS (dBFS) | F0 (Hz) | Rhythm | Returned marks |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| Tune | statement | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| Tune | wh | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| Tune | yesno | en | 2.085 | -30.16 | 124.6 | 60.3 | yesno |
| Tune | echo | en | 2.085 | -29.26 | 129.7 | 60.3 | yesno |
| Tune | continuation | en | 2.085 | -30.05 | 124.0 | 60.3 | — |
| Tune | alt-rise | en | 2.085 | -29.97 | 124.7 | 60.3 | yesno |
| Tune | tag-ask | en | 2.085 | -30.74 | 113.6 | 60.3 | yesno |
| Tune | tag-confirm | en | 2.085 | -31.03 | 113.3 | 60.3 | — |
| Tune | exclamation | en | 2.085 | -30.45 | 121.8 | 60.3 | Ṿ |
| Tune | command | en | 2.085 | -30.41 | 124.0 | 60.3 | — |
| Tune | parenthesis | en | 1.944 | -30.78 | 117.2 | 60.3 | — |
| Tune | call | en | 2.085 | -30.74 | 115.0 | 60.3 | — |
| Tune | IK1 | ru | 1.614 | -29.82 | 113.1 | 48.6 | — |
| Tune | IK2 | ru | 1.614 | -28.57 | 114.5 | 48.6 | — |
| Tune | IK3 | ru | 1.614 | -29.25 | 114.8 | 48.6 | yesno |
| Tune | IK4 | ru | 1.614 | -29.48 | 115.1 | 48.6 | — |
| Tune | IK5 | ru | 1.614 | -27.48 | 154.6 | 48.6 | — |
| Tune | IK6 | ru | 1.614 | -29.08 | 115.3 | 48.6 | — |
| Tune | IK7 | ru | 1.614 | -29.45 | 114.2 | 48.6 | — |
| Phrase | List | en | 2.334 | -31.16 | 115.5 | 84.6 | continuation lento |
| Phrase | Aside | en | 3.045 | -31.67 | 105.6 | 45.2 | continuation lento Ṿ |
| Phrase | Alternative | en | 1.930 | -32.43 | 118.6 | 19.8 | alt-rise wh lento |
| Phrase | Tag | en | 2.141 | -31.16 | 118.7 | 73.5 | continuation exclamation confident |
| Phrase | Lexical tones | zh | 1.736 | -32.07 | 111.3 | 38.2 | — |
| Phrase | Pitch accents | hi | 1.540 | -31.34 | 107.0 | 52.2 | — |
| Phrase | Stress | en | 2.082 | -30.02 | 118.5 | 61.9 | — |
| Phrase | Focus | en | 2.167 | -29.09 | 102.3 | 60.0 | f |
| standard | en-US | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| standard | en-GB | en | 2.194 | -30.11 | 122.7 | 74.0 | — |
| standard | en-AU | en | 2.194 | -30.44 | 122.7 | 74.0 | — |
| standard | en-IN | en | 2.132 | -29.62 | 121.4 | 75.6 | — |
| regional | en-CA | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| foreign | en-x-ru | en | 2.181 | -31.32 | 112.7 | 19.7 | — |
| foreign | en-x-hi | en | 2.221 | -30.75 | 112.5 | 27.3 | — |
| foreign | en-x-zh | en | 2.813 | -29.98 | 118.1 | 21.3 | lento |
| standard | ru-RU | ru | 1.614 | -29.82 | 113.1 | 48.6 | — |
| regional | ru-x-north | ru | 1.614 | -29.82 | 113.1 | 48.6 | — |
| regional | ru-x-south | ru | 1.614 | -29.82 | 113.1 | 48.6 | — |
| foreign | ru-x-en | ru | 1.538 | -27.97 | 122.4 | 51.9 | — |
| foreign | ru-x-hi | ru | 1.746 | -29.89 | 110.5 | 28.2 | — |
| foreign | ru-x-zh | ru | 1.939 | -28.63 | 120.3 | 23.1 | hesitant |
| standard | hi-IN | hi | 1.540 | -31.34 | 107.0 | 52.2 | — |
| regional | hi-x-east | hi | 1.540 | -31.34 | 107.0 | 52.2 | — |
| foreign | hi-x-en | hi | 1.563 | -30.80 | 112.9 | 48.0 | — |
| foreign | hi-x-ru | hi | 1.500 | -31.54 | 110.8 | 55.9 | p |
| foreign | hi-x-zh | hi | 2.350 | -29.98 | 114.1 | 66.6 | lento |
| standard | zh-CN | zh | 1.736 | -32.07 | 111.3 | 38.2 | — |
| regional | zh-TW | zh | 1.736 | -32.15 | 111.4 | 38.2 | — |
| regional | zh-x-south | zh | 1.720 | -32.44 | 111.3 | 38.2 | — |
| foreign | zh-x-en | zh | 1.411 | -32.14 | 115.8 | 51.0 | allegro |
| foreign | zh-x-ru | zh | 1.304 | -32.97 | 113.2 | 32.1 | allegro |
| foreign | zh-x-hi | zh | 1.897 | -31.90 | 109.4 | 51.5 | — |
| Control | normal | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| Voice | pp | en | 2.085 | -49.92 | 97.0 | 60.3 | pp |
| Voice | p | en | 2.085 | -40.91 | 97.5 | 60.3 | p |
| Voice | f | en | 2.158 | -21.28 | 172.3 | 60.3 | f |
| Voice | ff | en | 2.303 | -11.37 | 223.3 | 60.3 | ff |
| Voice | W | en | 2.693 | -47.92 | — | 60.3 | W lento |
| Voice | V̤ | en | 2.085 | -31.51 | 120.2 | 60.3 | 3V̤ |
| Voice | V̰ | en | 2.085 | -33.57 | 76.7 | 60.3 | V̰ |
| Voice | C | en | 2.085 | -34.82 | 64.5 | 60.3 | C |
| Voice | V͈ | en | 2.085 | -29.09 | 122.0 | 60.3 | V͈ |
| Voice | V͉ | en | 2.085 | -31.13 | 120.7 | 60.3 | V͉ |
| Voice | F | en | 2.085 | -34.83 | 192.2 | 60.3 | F |
| Voice | V! | en | 2.085 | -29.28 | 122.2 | 60.3 | V! |
| Voice | Ṿ | en | 2.389 | -34.09 | 120.6 | 60.3 | Ṿ |
| Voice | allegro | en | 1.618 | -30.34 | 121.9 | 60.3 | allegro |
| Voice | lento | en | 2.760 | -30.32 | 120.7 | 60.3 | lento |
| Effort | crescendo | en | 2.456 | -25.76 | 147.2 | 23.1 | crescendo |
| Effort | diminuendo | en | 2.456 | -33.63 | 103.7 | 23.1 | diminuendo |
| Expression | neutral | en | 2.085 | -30.35 | 121.1 | 60.3 | — |
| Expression | angry | en | 1.674 | -21.36 | 270.3 | 60.3 | angry 3V̤ Ṿ |
| Expression | happy | en | 1.640 | -21.68 | 211.1 | 60.3 | ff happy |
| Expression | sad | en | 3.825 | -38.17 | 96.8 | 60.3 | 3V̤ sad |
| Expression | afraid | en | 1.673 | -23.25 | 428.6 | 49.9 | afraid |
| Expression | bored | en | 2.804 | -35.70 | 98.3 | 88.9 | bored |
| Expression | surprised | en | 2.296 | -21.94 | 224.4 | 56.1 | surprised ff |
| Expression | disgusted | en | 3.209 | -31.55 | 104.5 | 76.3 | disgusted Ṿ |
| Expression | tender | en | 2.442 | -39.10 | 107.9 | 60.3 | 3V̤ |
| Expression | sarcastic | en | 2.751 | -31.07 | 108.6 | 82.9 | sarcastic Ṿ |
| Expression | confident | en | 2.021 | -26.16 | 133.6 | 60.3 | — |
| Expression | hesitant | en | 3.003 | -33.82 | 135.5 | 58.7 | hesitant |
