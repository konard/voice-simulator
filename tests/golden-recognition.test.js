/** Regression checks for issue 83's supplementary recognition measures. Unlicense. */
import { expect, it } from 'test-anywhere';
import {
  buildReport,
  goalStatus,
} from '../scripts/state-of-the-art-report.mjs';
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

it('keeps absent and duplicate language cells from certifying the table', () => {
  const count = { total: 5, edits: 2 };
  const observation = { complete: true, identified: false };
  const golden = { command: 'measure', commit: 'abc', rows: [], switches: [] };
  const languages = ['en', 'ru', 'hi', 'zh'];
  const settings = [8000, 16000].flatMap((sampleRate) =>
    ['low', 'medium', 'high'].flatMap((level) =>
      ['batch', 'stream'].map((input) => ({ sampleRate, level, input }))
    )
  );
  for (const setting of settings) {
    for (const lang of languages) {
      for (let n = 1; n <= 6; n++) {
        golden.rows.push({
          ...setting,
          ...observation,
          lang,
          id: `${lang}-0${n}`,
          per: count,
          ser: count,
          wer: lang === 'zh' ? null : count,
          cer: count,
        });
      }
      for (const next of languages.filter((code) => code !== lang)) {
        golden.switches.push({
          ...setting,
          ...observation,
          pair: [`${lang}-01`, `${next}-01`],
        });
      }
    }
  }
  const build = () => buildReport({ commit: 'abc', recognitionGolden: golden });
  const { data, markdown } = build();
  expect(data.recognitionGolden.rows.length).toBe(48);
  expect(data.recognitionGolden.rows[0].ser).toBe(0.4);
  expect(markdown).toContain('0/12');
  expect(goalStatus('listening-errors', data)).toBe('met');
  expect(goalStatus('listening-output', data)).toBe('not measured');
  golden.rows.pop();
  expect(goalStatus('listening-errors', build().data)).toBe('not measured');
  golden.rows.push(golden.rows[0]);
  expect(build).toThrow(/duplicate/u);
  golden.commit = 'other';
  expect(build().data.recognitionGolden).toBeUndefined();
});
