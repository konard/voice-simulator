/** Golden recordings and constructed language switches. Unlicense. */
const languages = ['en', 'ru', 'hi', 'zh'];

export function scoreOutput(result, lang, start, end) {
  // Assign by word midpoint so a boundary word can count on only one side.
  const words = result.words.filter((word) => {
    const center = (word.start + word.end) / 2;
    return center >= start && center < end;
  });
  const counts = new Map();
  for (const word of words) {
    counts.set(word.language, (counts.get(word.language) ?? 0) + 1);
  }
  const right = counts.get(lang) ?? 0;
  return {
    identified: right > words.length / 2,
    complete: Boolean(
      result.ipa &&
      result.text &&
      result.languages.length &&
      words.length &&
      words.every(
        (word) =>
          word.text &&
          word.language &&
          word.ipa &&
          Number.isFinite(word.start) &&
          word.start >= 0 &&
          word.start < word.end &&
          word.syllables.length &&
          word.syllables.every(
            (s) =>
              s.ipa &&
              s.start >= word.start - 1e-6 &&
              s.start < s.end &&
              s.end <= word.end + 1e-6
          )
      )
    ),
  };
}

export function measureErrors(api, row, result) {
  const syllables = (ipa) =>
    api.syllabifyIpa(ipa, { language: row.lang }).flat();
  const count = (a, b, unit) => {
    const { distance, referenceLength } = api.errorRate(a, b, unit);
    return { edits: distance, total: referenceLength };
  };
  return {
    per: count(row.ipa, result.ipa, 'phone'),
    ser: count(syllables(row.ipa), syllables(result.ipa)),
    wer: row.lang === 'zh' ? null : count(row.text, result.text, 'word'),
    cer: count(row.text, result.text, 'char'),
  };
}

function read(api, samples, sampleRate, level, live) {
  const options = { sampleRate, level, languages, engine: 'js' };
  try {
    if (!live) {
      return api.recognize(samples, sampleRate, options);
    }
    const stream = api.createRecognizer(options);
    stream.on('error', (error) => {
      throw error;
    });
    const chunk = sampleRate / 50;
    for (let i = 0; i < samples.length; i += chunk) {
      stream.push(samples.subarray(i, i + chunk));
    }
    return stream.flush();
  } catch (error) {
    if (
      !(error instanceof api.RecognitionError) ||
      !['empty', 'too-noisy'].includes(error.code)
    ) {
      throw error;
    }
    // Rejections contribute deletions and a missed language.
    return { words: [], text: '', ipa: '', languages: [] };
  }
}

function scorePair(api, a, b, sampleRate, level, live) {
  const offset = a.samples.length + sampleRate / 2;
  const samples = new Float32Array(offset + b.samples.length);
  samples.set(a.samples);
  samples.set(b.samples, offset);
  const result = read(api, samples, sampleRate, level, live);
  const first = scoreOutput(result, a.lang, 0, a.samples.length / sampleRate);
  const second = scoreOutput(
    result,
    b.lang,
    offset / sampleRate,
    samples.length / sampleRate
  );
  return {
    pair: [a.id, b.id],
    identified: first.identified && second.identified,
    complete: first.complete && second.complete,
  };
}

export function measureGolden(api, recordings) {
  const rows = [];
  const switches = [];
  for (const sampleRate of [8000, 16000]) {
    const clips = recordings.map((row) => ({
      ...row,
      samples: api.resample(row.samples, row.sampleRate, sampleRate),
    }));
    for (const level of ['low', 'medium', 'high']) {
      for (const live of [false, true]) {
        const setting = { sampleRate, level, input: live ? 'stream' : 'batch' };
        for (const row of clips) {
          const result = read(api, row.samples, sampleRate, level, live);
          rows.push({
            ...setting,
            id: row.id,
            lang: row.lang,
            ...measureErrors(api, row, result),
            ...scoreOutput(
              result,
              row.lang,
              0,
              row.samples.length / sampleRate
            ),
            identified: result.languages[0]?.language === row.lang,
          });
        }
        for (const lang of languages) {
          const a = clips.find((row) => row.lang === lang);
          for (const next of languages.filter((code) => code !== lang)) {
            const b = clips.find((row) => row.lang === next);
            switches.push({
              ...setting,
              ...scorePair(api, a, b, sampleRate, level, live),
            });
          }
        }
        console.log(
          'Scored golden recordings and directed language switches',
          setting
        );
      }
    }
  }
  return { rows, switches };
}
