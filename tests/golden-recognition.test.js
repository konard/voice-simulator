/** Regression checks for issue 83's supplementary recognition measures. Unlicense. */
import { expect, it } from 'test-anywhere';
import { errorRate, syllabifyIpa } from '../src/index.js';
import {
  measureErrors,
  scoreOutput,
} from '../experiments/issue-83-recognition.mjs';

it('scores phone, syllable, word and character edits against the supplied transcription', () => {
  const api = { errorRate, syllabifyIpa };
  const row = { lang: 'en', ipa: 'ma ta', text: 'ma ta' };
  const result = { ipa: 'ma', text: 'ma' };
  expect(measureErrors(api, row, result)).toEqual({
    per: { edits: 2, total: 4 },
    ser: { edits: 1, total: 2 },
    wer: { edits: 1, total: 2 },
    cer: { edits: 2, total: 4 },
  });
  expect(measureErrors(api, row, { ipa: '', text: '' }).ser).toEqual({
    edits: 2,
    total: 2,
  });
  expect(measureErrors(api, { ...row, lang: 'zh' }, result).wer).toBe(null);
});

it('requires timed IPA and a separate strict language majority on each side of a switch', () => {
  const segment = (language, start) => {
    const word = { start, end: start + 0.5, language, text: 'ma', ipa: 'ma' };
    return { ...word, syllables: [word] };
  };
  const result = {
    text: 'ma ma',
    ipa: 'ma ma',
    languages: [{ language: 'en' }, { language: 'hi' }],
    words: [segment('en', 0), segment('hi', 1)],
  };
  expect(scoreOutput(result, 'en', 0, 1)).toEqual({
    identified: true,
    complete: true,
  });
  expect(scoreOutput(result, 'en', 1, 2).identified).toBe(false);
  expect(scoreOutput(result, 'hi', 0, 2).identified).toBe(false);
  expect(scoreOutput(result, 'hi', 2, 3).complete).toBe(false);
  result.words[1].syllables[0].end = 2;
  expect(scoreOutput(result, 'hi', 1, 2)).toEqual({
    identified: true,
    complete: false,
  });
});
