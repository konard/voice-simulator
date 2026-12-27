# Speaking and listening with compact language packs

Use the same language code for synthesis and recognition. The app lists
the languages under both speech and recognition. Choose the language
explicitly for listening. Automatic audio recognition and automatic IPA
language identification search English, Russian, Hindi and Mandarin by
default. Those four have larger vocabularies and calibrated models.
For audio that could be French or English, for example, pass
`{ languages: ['en', 'fr'] }` to `recognize`. The decoder can switch
languages at a pause of at least 300 ms.

```sh
node bin/voice-simulator.js ipa 'Hola mundo' --lang es
node bin/voice-simulator.js text 'ˈola ˈmundo' --lang es
node bin/voice-simulator.js say 'Hola mundo' --lang es --tier telephone --seed 1 -o speech.wav
node bin/voice-simulator.js recognize speech.wav --lang es
```

```js
import { addLexicon, synthesize, recognize } from 'voice-simulator';

addLexicon('id', { kudaku: 'kudaku' });
const { samples, sampleRate } = synthesize('Selamat pagi', {
  lang: 'id',
  tier: 'medium',
  seed: 1,
});
const result = recognize(samples, sampleRate, {
  languages: ['id'],
  modes: false,
});
console.log(result.ipa, result.text);
```

`GET /api/languages` returns the names, codes and samples. The library
exposes the same entries in `LANGUAGES`. For IPA with several possible
languages, give `identifyLanguage` a list such as
`{ languages: ['es', 'pt'] }`. The small vocabularies have uniform priors,
so results on mixed speech can favor short, frequent-sounding words.

## Coverage

| Code | Language   | Entries | Example        | Rules and limitations                                                                                                    |
| ---- | ---------- | ------: | -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| es   | Spanish    |     135 | Hola mundo     | Seseo, tap and trill, stress marks and common digraphs. Some vowel groups and lenition vary.                             |
| fr   | French     |     129 | Merci beaucoup | Nasal vowels, spelling groups and silent endings. No general liaison or contextual schwa deletion.                       |
| pt   | Portuguese |     125 | Muito obrigado | Brazilian-style final vowels, nasal vowels and stress. Dialectal consonants and vowel openness vary.                     |
| id   | Indonesian |     105 | Selamat pagi   | Spelling groups including ng, ny, kh and sy. Unmarked e defaults to schwa outside the dictionary.                        |
| ar   | Arabic     |      84 | صباح الخير     | Standard Arabic letters, short vowel marks, doubling and long vowels. Unwritten vowels require lexical knowledge.        |
| ur   | Urdu       |      79 | میں ٹھیک ہوں   | Urdu script, aspirates, retroflexes and long vowels. Unwritten vowels and contextual vowel letters are ambiguous.        |
| bn   | Bengali    |      83 | আমি বাংলা বলি  | Independent vowels, vowel signs, inherent vowels and virama. Irregular conjuncts and vowel changes need lexical entries. |

For shared scripts, text detection uses a few distinctive Latin words
and Urdu letters. Short text can be ambiguous. Set `lang` explicitly or
use SSML `<lang xml:lang="…">` spans when mixing languages. Numbers in
compact packs are spoken digit by digit. Write out dates, currency and
other symbols. Native digits, sentence punctuation and word offsets are
preserved for highlighting. These packs use the default duration and
intonation models and have no regional accent profiles.

[The word lists](../src/g2p/language-packs.js) and
[spelling rules](../src/g2p/pack-rules.js) are original work under the
Unlicense. A word outside the list still goes through the spelling rules.
For a known pronunciation, use `addLexicon` before recognition or synthesis.
The `lexicon` option to `textToIpa` affects only that call. The app can
also load a same-origin `lexicons/<code>-full.json` file with user entries.

## A local dictionary for both directions

In the app, select a compact language in the listening panel. Load a
UTF-8 JSON file under **Dictionary for speech and recognition**. Choose
that same language in the speech panel. Try this Spanish example with
the invented spelling `xalabra` and the text `Hola xalabra`.

```json
{ "xalabra": "kaˈlabɾa" }
```

The app accepts one file per compact language, up to 64 KiB and 512
distinct words. Use one IPA string per word, with up to 64 UTF-16 units
each for the key and value. Use phones from that language's pack,
since a valid IPA symbol may lack a corresponding acoustic model.
A valid new file replaces the previous selection. The dictionary stays
in memory on this device until removal or page reload. Start a new
listening session after a change. Files already spoken retain their
original audio.

The CLI reads the dictionary independently in each process. With the
example saved as `words.json`, run

```sh
node bin/voice-simulator.js say 'Hola xalabra' --lang es --lexicon words.json --tier telephone --seed 1 -o speech.wav
node bin/voice-simulator.js recognize speech.wav --lang es --lexicon words.json
```

## How recognition works

The IPA trie and word decoder use the same readings. The optional phone
decoder counts transitions and long vowels from the pack on first use.
The word decoder uses the existing Gaussian HMM trained on synthetic
speech in four languages. [Shared acoustic states](../src/recognition/hmm-network.js)
approximate missing phones while the lexical path retains its original
IPA. For example, Arabic /q/ shares the acoustic states of /k/. This can
confuse distinct words. A search limited to compact packs uses a larger word
insertion penalty to compensate for the much smaller vocabularies.
Unknown sounds receive approximate spellings in the selected script.

### Compact acoustic states

When any candidate is a compact pack, the word decoder adds three
Gaussian states each for /ʁ ɔ̃ ø y ħ ʕ ɛ̃ː/. This distinguishes rounded
French vowels, Arabic pharyngeals and long nasal vowels that the shared
model confused. A short vowel mapped to another language’s long nasal
vowel still uses the original approximation. Compact words containing
/y/ or /ɛ̃ː/ retain both the original and supplemental readings. The
other four languages keep their original acoustic states, including in
the same search.

The [calibration script](../experiments/issue-83-calibrate.mjs) renders
16 strings of generated syllables at alternating telephone and medium
tiers with seeds 21 through 36. It divides each simulated sound into
thirds, measures a mean and diagonal variance of the projected acoustic
features in each third, and quantizes these statistics with the existing
HMM packer. It uses no example sentences or recorded audio. The model
stores the statistics only. Variance regularization (0.4, or 0.08 for
long vowels) and score offsets (2 or 5 log units per frame respectively)
are empirical settings chosen during the synthetic checks below.

Regenerate the supplement from the repository root with

```sh
node experiments/issue-83-calibrate.mjs > src/recognition/data/pack-acoustics.js
node_modules/.bin/prettier --write src/recognition/data/pack-acoustics.js
```

### Checking competing languages against the simulator

For short recordings the word decoder keeps the best surviving phrase
ending in silence in each candidate language. It checks for a quiet
30 ms lead, an 80 ms tail and a duration between 0.3 and 2.5 seconds.
Only phrases of up to 12 known words qualify. If the highest scoring
language already explains the duration, it wins. Otherwise, for an
alternative whose planned length matches within two samples, the
decoder renders the words with the default voice and seed 1 at the
waveguide tier corresponding to the original sample rate. A single
matching language can replace the original decision. Matching requires
mean squared error at most 0.1 over the 12 cepstral coefficients
excluding the energy term. Different speakers, trimming and background
noise can prevent this verification. Recognition still returns the
acoustic result when verification is inconclusive.

## Reproduce the synthetic checks

```sh
node --test tests/language-packs.test.js tests/compact-user-lexicons.test.js
node experiments/issue-83-language-check.mjs medium
node experiments/issue-83-language-check.mjs telephone
node experiments/issue-83-language-check.mjs medium --controls
node experiments/issue-83-language-check.mjs telephone --controls
```

The script synthesizes two short phrases per language with seed 1 and the
JavaScript solver. It compares the lowercased words without punctuation
against two paths. One uses the original IPA with word boundaries. The
other gives the recognizer only samples, sample rate and language, with
mode analysis disabled. Each line includes the expected text, both
outputs, exact matches, RMS and peak amplitude.

The first set has 14 phrases. The optional `--controls` set uses seed 73
and 22 different French, Arabic, Urdu and Bengali phrases. The comparison
uses the same inputs and code paths before and after adding the acoustic
states.

| Input           | First set before | First set after | Controls before | Controls after |
| --------------- | ---------------: | --------------: | --------------: | -------------: |
| IPA             |            14/14 |           14/14 |           20/22 |          20/22 |
| Medium audio    |             9/14 |           12/14 |           10/22 |          14/22 |
| Telephone audio |            12/14 |           14/14 |           12/22 |          14/22 |

Medium audio in the first set still yielded
`bonjour pour monde merci beaucoup` for `bonjour tout le monde merci beaucoup`
and `আমি বাংলা বই` for `আমি বাংলা বলি`. Before adding spelling context, the two IPA control errors both
returned the singular `ami` for `amis`, which have the same reading in
this pack. These are development checks on in-vocabulary synthesized
phrases. They do not measure naturalness, generalization to new speakers
or accuracy on human recordings.

### With English as a second candidate

Run the same checks with `--with-en` to compare the target language
against English on each clip. For a trace of the last word paths
before render verification, run the two additional commands below.

```sh
for tier in telephone medium; do
  node experiments/issue-83-language-check.mjs "$tier" --with-en
  node experiments/issue-83-language-check.mjs "$tier" --with-en --controls
done
node experiments/issue-83-mixed-search.mjs fr medium
node experiments/issue-83-mixed-search.mjs ur telephone
```

| Quality   | Set      | Exact at `bd6e3af2` | Exact at `b946a111` |
| --------- | -------- | ------------------: | ------------------: |
| Telephone | First    |                9/14 |               11/14 |
| Telephone | Controls |                7/22 |               12/22 |
| Medium    | First    |                8/14 |               10/14 |
| Medium    | Controls |                7/22 |               12/22 |

At medium quality the word search retained both “that worried” and
“je peux lire” for the French input “Je peux lire.” Widening the
beam from 120 to 200 did not change the English preference. Only the
French reading matched the duration and spectrum. The regression in
`tests/language-packs.test.js` also checks that a signal with the same
length and reversed interior cannot pass this comparison.

### Spelling from context

The French pack uses a small penalty (0.001) to break ties between
identical readings. For example, after `deux`, prefer `amis` over
`ami`. The IPA search resets this preference at a pause. It also
applies to the acoustic word search. Editing a dictionary rebuilds
the pairs so a pronunciation override can remove an ambiguity.
The number and gender rules cover only familiar suffixes and a few
function words. They cannot determine gender in `mon ami` or
`mon amie`. Request alternatives with `nbest`, for example
`voice-simulator text 'mɔ̃ ami' --lang fr --nbest 3 --json`.

After adding context, the commands above gave the following exact
matches with the same seeds. Across both tiers, adding English as
a candidate gave 48/72 correct, up from 45/72 at `b946a111`. No
previously correct audio reading changed in that comparison.

| Quality   | Set      |   IPA | Audio | Audio with English |
| --------- | -------- | ----: | ----: | -----------------: |
| Telephone | First    | 14/14 | 14/14 |              11/14 |
| Telephone | Controls | 22/22 | 15/22 |              13/22 |
| Medium    | First    | 14/14 | 12/14 |              10/14 |
| Medium    | Controls | 22/22 | 16/22 |              14/22 |

Run `node experiments/issue-83-homophones.mjs` for four pairs with
different spellings but identical IPA and identical 8 kHz samples.
For example, “I see the sun.” and “I see the son.” both produced
11,697 samples with seed 1. Given the same samples and settings, an
audio-only decoder must return the same first choice for both. The
IPA search retained both spellings. The audio search returned “icy
the some” for that pair, an additional recognition error.
