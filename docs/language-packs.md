# Speaking and listening with compact language packs

Use the same language code for synthesis and recognition. The app lists
the languages under both speech and recognition. Choose the language
explicitly for listening. Automatic audio recognition and automatic IPA
language identification search English, Russian, Hindi and Mandarin by
default. Those four have larger vocabularies and calibrated models.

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
| fr   | French     |     128 | Merci beaucoup | Nasal vowels, spelling groups and silent endings. No general liaison or contextual schwa deletion.                       |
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
confuse distinct words. Search over compact packs uses a larger word
insertion penalty to compensate for the much smaller vocabularies.
Unknown sounds receive approximate spellings in the selected script.

## Reproduce the synthetic checks

```sh
node --test tests/language-packs.test.js
node experiments/issue-83-language-check.mjs medium
node experiments/issue-83-language-check.mjs telephone
```

The script synthesizes two short phrases per language with seed 1 and the
JavaScript solver. It compares the lowercased words without punctuation
against two paths. One uses the original IPA with word boundaries. The
other gives the recognizer only samples, sample rate and language, with
mode analysis disabled. Each line includes the expected text, both
outputs, exact matches, RMS and peak amplitude.

| Input           | Exact phrases out of 14 | Phrases with errors                                                                     |
| --------------- | ----------------------: | --------------------------------------------------------------------------------------- |
| IPA             |                      14 | None                                                                                    |
| Medium audio    |                       9 | Both French phrases, the additional Arabic and Bengali phrases, and the Urdu app sample |
| Telephone audio |                      12 | Both French phrases                                                                     |

For example, medium audio yielded `je voix dix café` for `je veux du café`
and `আমি বাংলা বই` for `আমি বাংলা বলি`. These are development checks on
in-vocabulary synthesized phrases. They do not measure naturalness,
generalization to new speakers or accuracy on human recordings.
