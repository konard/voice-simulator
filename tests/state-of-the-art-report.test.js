/** Regression tests for the public evaluation. Unlicense. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL } from 'node:url';
import { describe, expect, it } from 'test-anywhere';
import {
  buildReport,
  goalStatus,
  main,
} from '../scripts/state-of-the-art-report.mjs';
import { analyzeStudy, validateResult } from '../scripts/sota/listening.mjs';
import { loadManifest } from '../scripts/golden.mjs';

const fixtures = () =>
  JSON.parse(
    readFileSync(
      new URL('./fixtures/sota/inputs.json', import.meta.url),
      'utf8'
    )
  );

describe('copy evaluation', () => {
  const rows = loadManifest().utterances.flatMap(({ id }) =>
    ['medium', 'studio'].map((tier) => ({
      id,
      tier,
      f0: { rmseCents: 100, vde: 0.1 },
      timingError: 20,
      mcd: 70,
    }))
  );
  const copyThresholds = {
    f0RmseCents: 100,
    voicingError: 0.1,
    timingErrorMs: 20,
    mcdDb: 70,
  };
  const status = (measurements, limits = copyThresholds) =>
    goalStatus('copy-quality', {
      copy: { rows: measurements },
      copyThresholds: limits,
    });
  it('cannot certify a limited run or a duplicated recording and tier', () => {
    expect(status(rows)).toBe('met');
    expect(status(rows.slice(0, 2))).toBe('not measured');
    expect(status([rows[1], ...rows.slice(1)])).toBe('not measured');
  });
  it('requires all four limits and rejects impossible measurements', () => {
    expect(status(rows, { mcdDb: 70 })).toBe('not measured');
    for (const timingError of [null, -1, 21]) {
      expect(status([{ ...rows[0], timingError }, ...rows.slice(1)])).toBe(
        'not met'
      );
    }
  });
  it('recomputes copy stage results when saved pass flags disagree', () => {
    const folder = mkdtempSync(join(tmpdir(), 'copy-report-'));
    const commit = 'a'.repeat(40);
    const write = (name, data) =>
      writeFileSync(
        join(folder, `${name}.json`),
        JSON.stringify({ commit, ...data })
      );
    try {
      write('evaluation', {});
      write('copy-synthesis', { rows });
      write('copy-voice-fit', {
        gates: [{ passed: true }],
        synthetic: [],
        golden: [{ id: 'a', transcript: true, distance: 2, presetDistance: 1 }],
      });
      write('copy-refinement', {
        improved: 2,
        rows: [
          { base: 2, refined: 1 },
          { base: 2, refined: null },
        ],
      });
      write('copy-voice-session', {
        synthetic: [
          {
            id: 'child',
            converged: true,
            truth: { pitch: 200, speechRate: 1, vocalTractLength: 14 },
            last: { pitch: 4, speechRate: 0.08, vocalTractLength: 0 },
            uncertainty: { pitch: 2, speechRate: 0.01, vocalTractLength: 0 },
          },
          {
            id: 'at-limit',
            converged: true,
            truth: { pitch: 200, speechRate: 1, vocalTractLength: 14 },
            last: { pitch: 4, speechRate: 0.05, vocalTractLength: 0.42 },
            uncertainty: { pitch: 2, speechRate: 0.02, vocalTractLength: 0.14 },
          },
          { id: 'missing', converged: 'false' },
        ],
        golden: [
          { distances: [1, 1.1, 0.8], passed: true },
          { distances: [1, 0.9], passed: false },
          { distances: [], passed: true },
        ],
        speakerChange: { changes: [] },
        realtime: {},
      });
      main(['--docs', folder, '--heavy', folder]);
      const data = JSON.parse(
        readFileSync(join(folder, 'state-of-the-art.json'), 'utf8')
      );
      expect(goalStatus('copy-fit', data)).toBe('not met');
      expect(data.copyStages.refinement.improved).toBe(1);
      expect(data.copyStages.refinement.invalid).toBe(1);
      expect(data.copyStages.session.passed).toBe(1);
      expect(data.copyStages.session.converged).toBe(2);
      expect(data.copyStages.session.recovered).toBe(1);
      expect(
        readFileSync(join(folder, 'state-of-the-art.md'), 'utf8')
      ).toContain(
        '1/3 synthetic voices met all recovery and uncertainty limits'
      );
      expect(goalStatus('copy-passes', data)).toBe('not met');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
  it('reports missed refinement even without a session summary', () => {
    const status = (improved) =>
      goalStatus('copy-passes', {
        copyStages: { refinement: { improved, total: 5 } },
        copyThresholds: { refinementMissRate: 0.2 },
      });
    expect(status(3)).toBe('not met');
    expect(status(4)).toBe('not measured');
  });
});

describe('public evaluation', () => {
  it('builds all five parts and the goals table', () => {
    const { markdown, data } = buildReport(fixtures());
    for (const part of ['A', 'B', 'C', 'D', 'E']) {
      expect(markdown).toContain(`## Part ${part}.`);
    }
    expect(markdown).toContain('## Goals');
    expect(markdown).toContain('**44 (+2, worse)**');
    expect(markdown).toContain('**0.8 (-0.3, worse)**');
    expect(data.qualityRows[0].values.f0MeanCents.worse).toBe(false);
    expect(markdown).toContain('Fixture CPU');
    expect(markdown).toContain('rust-mt');
  });

  it('decides the recording goal with both confidence intervals', () => {
    const inputs = fixtures();
    expect(goalStatus('recording-en', inputs)).toBe('met');
    expect(buildReport(inputs).markdown).toContain('56.9%');
    inputs.listening['sota-abx-en'].abx.all.correct = 130;
    expect(goalStatus('recording-en', inputs)).toBe('not met');
  });

  it('requires complete and internally consistent listening evidence', () => {
    const inputs = fixtures();
    const abx = inputs.listening['sota-abx-en'];
    const natural = inputs.listening['sota-naturalness-en'];
    for (const counts of [
      { correct: 0, total: 10 },
      { correct: -1, total: 200 },
      { correct: 100.5, total: 200 },
    ]) {
      abx.abx.all = counts;
      expect(goalStatus('recording-en', inputs)).toBe('not measured');
    }
    abx.abx.all = { correct: 100, total: 200 };
    natural.mushra.pairs[0].n = 18;
    expect(goalStatus('recording-en', inputs)).toBe('not measured');
    natural.minimum = 24;
    expect(goalStatus('naturalness-en', inputs)).toBe('not measured');
    natural.listeners = 24;
    natural.mushra.pairs[1].n = 20;
    expect(goalStatus('naturalness-en', inputs)).toBe('not measured');
  });

  it('separates render seeds as well as evaluation commits', () => {
    const inputs = fixtures();
    inputs.quality.settings = { seed: 7 };
    expect(buildReport(inputs).data.qualityRows).toEqual([]);
    inputs.quality.settings.seed = 1;
    expect(buildReport(inputs).data.qualityRows.length).toBe(1);
  });

  it('requires distinct language and tier rows to meet the baseline goal', () => {
    const values = Object.fromEntries(
      ['mcd', 'lsd', 'f0RmseCents', 'f1Percent', 'timingRms'].map((key) => [
        key,
        { delta: 1 },
      ])
    );
    const input = {
      baseline: { settings: { tiers: ['studio'] } },
      qualityRows: ['en', 'en', 'ru', 'hi'].map((lang) => ({
        lang,
        tier: 'studio',
        n: 6,
        values,
      })),
    };
    expect(goalStatus('speaking-baseline', input)).toBe('not measured');
    input.qualityRows[1].lang = 'zh';
    expect(goalStatus('speaking-baseline', input)).toBe('met');
  });

  it('marks missing and underpowered data and discards mismatched commits', () => {
    const inputs = fixtures();
    inputs.listening['sota-abx-en'].listeners = 19;
    inputs.listening['sota-abx-en'].underpowered = true;
    expect(goalStatus('recording-en', inputs)).toBe('not measured');
    expect(buildReport(inputs).markdown).toContain('Underpowered');
    delete inputs.listening;
    inputs.quality.generated.commit = 'previous';
    const { markdown, data } = buildReport(inputs);
    expect(data.goals.find(({ id }) => id === 'recording-en').status).toBe(
      'not measured'
    );
    expect(data.qualityRows).toEqual([]);
    expect(markdown).toContain('**not measured**. 0 screened listeners');
  });

  it('does not attribute an unverified legacy round trip to its parent', () => {
    const folder = mkdtempSync(join(tmpdir(), 'voice-report-'));
    const { lowest } = fixtures();
    const write = (name, data) =>
      writeFileSync(join(folder, `${name}.json`), JSON.stringify(data));
    try {
      write('evaluation', {
        commit: lowest.commit,
        runs: { all: 1234 },
        artifacts: {
          commit: lowest.commit,
          files: { roundtrip: { suite: 'all', sha256: '0'.repeat(64) } },
        },
      });
      write('lowest-settings', lowest);
      write('roundtrip', {
        groups: [
          {
            set: 'main',
            tier: 'telephone',
            lang: 'en',
            presets: ['male', 'female'],
            items: [{}],
            stats: { wer: { rate: 0 } },
          },
        ],
      });
      execFileSync(process.execPath, [
        'scripts/state-of-the-art-report.mjs',
        '--docs',
        folder,
        '--heavy',
        folder,
      ]);
      const result = readFileSync(
        join(folder, 'state-of-the-art.json'),
        'utf8'
      );
      expect(JSON.parse(result).roundtrip).toBe(undefined);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('includes a supplemental tier only at the evaluation commit', () => {
    const inputs = fixtures();
    inputs.qualitySupplement = {
      ...inputs.quality,
      cpu: 'Reference CPU',
      summary: [{ ...inputs.quality.summary[0], tier: 'reference' }],
    };
    const { markdown, data } = buildReport(inputs);
    expect(markdown).toContain('Reference CPU');
    expect(data.qualityRows.map(({ tier }) => tier)).toEqual([
      'studio',
      'reference',
    ]);
    inputs.qualitySupplement.generated = { commit: 'previous' };
    expect(buildReport(inputs).data.qualityRows.length).toBe(1);
  });
});

describe('workflow and reference evidence', () => {
  it('reports completed workflow timings and measured lowest-settings failures', () => {
    const inputs = fixtures();
    inputs.workflowTiming = {
      all: {
        commit: inputs.commit,
        run: 100,
        seconds: 7555,
        files: 30,
        passed: 18,
        exitCode: 1,
      },
      pullRequest: {
        commit: 'pull-request-revision',
        run: 101,
        seconds: 558,
        conclusion: 'success',
      },
    };
    inputs.lowest = {
      commit: inputs.commit,
      cells: {
        synthesis: {
          memory: {
            status: 'failed',
            metrics: { peakRssMb: { value: 390, limit: 256, pass: false } },
          },
        },
      },
    };
    inputs.roundtrip = [{ lang: 'zh', tier: 'telephone', cases: 40, cer: 0.3 }];
    const { data, markdown } = buildReport(inputs);
    expect(data.goals.find(({ id }) => id === 'heavy').status).toBe('met');
    expect(data.goals.find(({ id }) => id === 'roundtrip').status).toBe(
      'not met'
    );
    expect(markdown).toContain('18/30 test files passed');
    expect(markdown).toContain(
      '| synthesis | memory | peakRssMb | 390 | 256 |'
    );
    expect(markdown).toContain('| zh | telephone | 40 | — | 30% |');
    inputs.workflowTiming.all.commit = 'previous';
    expect(buildReport(inputs).data.workflowTiming).toBe(undefined);
  });

  it('labels the neural yardstick without using it in decisions', () => {
    const inputs = fixtures();
    expect(buildReport(inputs).markdown).toContain(
      'studio − neural (yardstick)'
    );
    expect(goalStatus('naturalness-en', inputs)).toBe('met');
  });

  it('rejects published numbers without a source or quote', () => {
    const inputs = fixtures();
    for (const reference of [
      { quote: '42' },
      { source: 'https://example.com/results' },
    ]) {
      expect(() =>
        buildReport({ ...inputs, publishedReferences: [reference] })
      ).toThrow(/source URL and quote/u);
    }
  });
});

describe('listening responses', () => {
  it('rejects unexpected fields in anonymous answers', () => {
    const id = 'sota-abx-en';
    const variants = [[{ id: 'en-01', type: 'abx' }]];
    const response = {
      schema: 1,
      test: id,
      listener: 'abcdef12',
      seed: 1,
      date: ['2026', '11', '28'].join('-'),
      headphones: true,
      nativeLanguage: 'en',
      trials: [
        {
          id: 'en-01',
          type: 'abx',
          x: 'a',
          answer: 'a',
          correct: true,
          plays: { a: 1, b: 1, x: 1 },
          seconds: 3,
        },
      ],
    };
    validateResult(response, id, variants);
    expect(() =>
      validateResult({ ...response, email: 'outside-schema' }, id, variants)
    ).toThrow(/unexpected field "email"/u);
    response.trials[0].plays.email = 0;
    expect(() => validateResult(response, id, variants)).toThrow(
      /unexpected field "email"/u
    );
  });

  it('accepts isolated-sound answers with the study’s seven conditions', () => {
    const id = 'sota-sounds';
    const alternatives = [
      'studio',
      'minimal',
      'espeak-ng',
      'klatt',
      'pink-trombone',
      'vocaltractlab',
    ];
    const order = ['reference', ...alternatives];
    const study = {
      id,
      sentences: [
        {
          id: 'a',
          extra: Object.fromEntries(
            alternatives.map((name) => [name, `${name}.wav`])
          ),
        },
      ],
    };
    const trial = {
      id: 'a',
      type: 'mushra',
      order,
      ratings: Object.fromEntries(order.map((name) => [name, 95])),
      plays: Object.fromEntries(order.map((name) => [name, 1])),
      seconds: 14,
    };
    const response = {
      schema: 1,
      test: id,
      listener: 'abcdef12',
      seed: 1,
      date: ['2026', '11', '28'].join('-'),
      headphones: true,
      nativeLanguage: 'en',
      trials: [trial],
    };
    expect(
      analyzeStudy(id, [study], [['response.json', response]]).listeners
    ).toBe(1);
  });

  function transcription(lang, sentences) {
    const id = `sota-intelligibility-${lang}`;
    return analyzeStudy(
      id,
      [
        {
          sentences: sentences.map((sentence) => ({
            id: sentence.id,
            text: sentence.text,
            type: 'intelligibility',
            tiers: ['studio'],
          })),
        },
      ],
      [
        [
          'response.json',
          {
            schema: 1,
            test: id,
            listener: 'abcdef12',
            seed: 1,
            date: ['2026', '11', '28'].join('-'),
            headphones: true,
            nativeLanguage: lang,
            trials: sentences.map(({ id, expected }) => ({
              id,
              type: 'intelligibility',
              typed: expected,
              plays: 1,
              seconds: 3,
            })),
          },
        ],
      ]
    );
  }

  it('weights word errors by the reference word count of each sentence', () => {
    const report = transcription('en', [
      { id: 'first', text: 'one two three', expected: 'one two three' },
      { id: 'second', text: 'four', expected: '' },
    ]);
    expect(report.wer.studio.mean).toBe(0.25);
  });

  it('counts Mandarin edits per character across sentences without spaces', () => {
    const report = transcription('zh', [
      { id: 'first', text: '天空。', expected: '天 空' },
      { id: 'second', text: '朋友来了。', expected: '朋友了' },
    ]);
    expect(report.cer.studio.mean).toBe(1 / 6);
    expect(report.wer).toBe(undefined);
  });
});

describe('public claims', () => {
  it('fails on an unsupported claim and accepts a link to the report', () => {
    const folder = mkdtempSync(join(tmpdir(), 'voice-claims-'));
    try {
      const file = join(folder, 'README.md');
      writeFileSync(
        file,
        'state-of-the-art speech\n\nThe next paragraph has a goal.\n'
      );
      const args = ['scripts/check-claims.mjs', file];
      expect(spawnSync(process.execPath, args).status).toBe(1);
      for (const suffix of [
        ' \n \nThis paragraph describes a goal.',
        ' [unrelated](https://example.org/docs/reports/state-of-the-art.md)',
        ' https://github.com/konard/voice-simulator/blob/main/docs/reports/state-of-the-art.md.fake',
      ]) {
        writeFileSync(file, `Human-like speech.${suffix}`);
        expect(spawnSync(process.execPath, args).status).toBe(1);
      }
      writeFileSync(
        file,
        'state-of-the-art speech. [Evaluation](docs/reports/state-of-the-art.md)\n'
      );
      execFileSync(process.execPath, args);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
