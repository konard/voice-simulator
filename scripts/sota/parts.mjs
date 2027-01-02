/** The tables of the public evaluation. Unlicense. */
import { URL } from 'node:url';
import { matrix } from '../lowest-report.mjs';
import { COLUMNS, DETAILED_COLUMNS, METRICS } from '../quality-report.mjs';
import {
  abxSummary,
  fixed,
  interval,
  label,
  MISSING,
  pair,
  percent,
} from './goals.mjs';
import { LANGUAGES, STUDIES } from './listening.mjs';

export const PARTS = {
  a: 'Part A. Objective quality',
  b: 'Part B. Listening tests',
  c: 'Part C. Recognition accuracy',
  d: 'Part D. Lowest-settings matrix',
  e: 'Part E. Speed',
};
export const anchor = (part) =>
  PARTS[part].toLowerCase().replaceAll('.', '').replaceAll(' ', '-');
const cell = (value) =>
  String(value ?? '—')
    .replaceAll('|', '\\|')
    .replace(/\s*\n\s*/gu, ' ');
export function table(head, rows) {
  const line = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join(
    '\n'
  );
}
const command = (value) => (value ? `Command \`${value}\`.` : '');
const provenance = (source = {}) =>
  [
    source.commit ? `Commit \`${source.commit}\`.` : '',
    source.cpu ? `CPU ${source.cpu}.` : '',
    command(source.command),
  ]
    .filter(Boolean)
    .join(' ');
const listened = (study) => study?.received > 0 || study?.listeners > 0;

const COLUMNS_BY_KEY = Object.fromEntries(
  [
    ...COLUMNS,
    ...DETAILED_COLUMNS,
    { key: 'f0MeanCents', label: 'f0 bias (cents)', scale: 1 },
    { key: 'ffe', label: 'FFE (%)', scale: 100 },
    { key: 'renderSeconds', label: 'Render (s)', scale: 1 },
  ].map((column) => [column.key, column])
);
const QUALITY_METRICS = [...METRICS, ...DETAILED_COLUMNS.map(({ key }) => key)];

function gapFromIdeal(value, key) {
  if (key === 'durationRatio') {
    return Math.abs(value - 1);
  }
  if (key === 'f0MeanCents') {
    return Math.abs(value);
  }
  if (key === 'f0Correlation') {
    return 1 - value;
  }
  return value;
}

export function qualityRows(quality, baseline, supplement) {
  const byLanguageAndTier = (entry) => [`${entry.lang}/${entry.tier}`, entry];
  const older = new Map((baseline?.summary ?? []).map(byLanguageAndTier));
  const current = new Map(
    [...(quality?.summary ?? []), ...(supplement?.summary ?? [])].map(
      byLanguageAndTier
    )
  );
  return [...current.values()]
    .filter(
      ({ lang, tier }) =>
        LANGUAGES.includes(lang) && !['noise', 'lowpass'].includes(tier)
    )
    .map((row) => {
      const before = older.get(`${row.lang}/${row.tier}`);
      const values = Object.fromEntries(
        QUALITY_METRICS.map((key) => {
          const value = row.mean?.[key];
          const base = before?.mean?.[key];
          const comparable =
            Number.isFinite(value) &&
            Number.isFinite(base) &&
            before.n === row.n;
          return [
            key,
            {
              value: value ?? null,
              delta: comparable ? Number((value - base).toPrecision(10)) : null,
              worse: comparable
                ? gapFromIdeal(value, key) > gapFromIdeal(base, key)
                : null,
            },
          ];
        })
      );
      return { lang: row.lang, tier: row.tier, n: row.n, values };
    });
}

function qualityCell(measurement, scale) {
  const { value, delta, worse } = measurement;
  if (value === null) {
    return '—';
  }
  const number = fixed(value * scale, 5);
  if (delta === null) {
    return `${number} (—)`;
  }
  const difference = `${delta >= 0 ? '+' : ''}${fixed(delta * scale, 5)}`;
  return worse
    ? `**${number} (${difference}, worse)**`
    : `${number} (${difference})`;
}

export function objective(data) {
  const { all, pullRequest } = data.workflowTiming ?? {};
  const workflow =
    all &&
    [
      `The [unbounded manual run](https://github.com/konard/voice-simulator/actions/runs/${all.run}) used \`LOWEST_PARALLEL=4 npm run test:heavy -- --suite all\`. The test step took ${all.seconds} seconds. ${all.passed}/${all.files} test files passed and the command exited ${all.exitCode}.`,
      pullRequest &&
        `The [PR workflow](https://github.com/konard/voice-simulator/actions/runs/${pullRequest.run}) on \`${pullRequest.commit}\` finished in ${pullRequest.seconds} seconds with conclusion \`${pullRequest.conclusion}\`. Run \`gh run view ${pullRequest.run} --json headSha,conclusion,createdAt,updatedAt\` to retrieve its timing.`,
    ]
      .filter(Boolean)
      .join(' ');
  if (!data.qualityRows.length) {
    return [
      `**${MISSING}** at the evaluation commit. [Golden-set baseline](baseline-quality.md).`,
      workflow,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  return [
    workflow,
    provenance(data.provenance.quality),
    provenance(data.provenance.qualitySupplement),
    'Language and tier means. Parentheses give the change from the [golden-set baseline](baseline-quality.md) at the same sample count. **Worse** marks a regression. A dash in parentheses indicates a missing historical value. The frozen baseline covers minimal, low, medium, high, ultra and studio. For pitch bias the ideal is 0 cents and for duration ratio the ideal is 1. Render time and RTF depend on the hardware.',
    table(
      [
        'Language',
        'Tier',
        'n',
        ...QUALITY_METRICS.map((key) => COLUMNS_BY_KEY[key].label),
      ],
      data.qualityRows.map(({ lang, tier, n, values }) => [
        lang,
        tier,
        n,
        ...QUALITY_METRICS.map((key) =>
          qualityCell(values[key], COLUMNS_BY_KEY[key].scale)
        ),
      ])
    ),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function studyTables(study) {
  if (!listened(study)) {
    return '**not measured**. 0 screened listeners. **Underpowered.**';
  }
  const lines = [
    `${study.listeners} screened listeners of ${study.received ?? study.listeners} received and ${study.eligible ?? study.listeners} eligible.${study.underpowered ? ` **Underpowered.** Target: ${study.minimum ?? 20} screened listeners.` : ''}`,
    command(study.command),
  ];
  if (study.mushra) {
    lines.push(
      table(
        ['Condition', 'Listeners', 'Mean (points)', 'Bootstrap 95%'],
        study.mushra.conditions.map(({ name, n, mean, low, high }) => [
          label(name),
          n,
          fixed(mean),
          interval({ low, high }),
        ])
      )
    );
    const paired = [
      'reference',
      ...study.mushra.conditions
        .map(({ name }) => name)
        .filter((name) => !['reference', 'studio'].includes(name)),
    ];
    const comparisons = paired
      .map((name) => [
        name,
        name === 'reference'
          ? pair(study, name, 'studio')
          : pair(study, 'studio', name),
      ])
      .filter(([, delta]) => delta);
    if (comparisons.length) {
      lines.push(
        table(
          [
            'Comparison',
            'Listeners',
            'Difference (points)',
            'Paired bootstrap 95%',
          ],
          comparisons.map(([name, delta]) => [
            name === 'reference'
              ? 'reference − studio'
              : `studio − ${label(name)}`,
            delta.n,
            fixed(delta.mean),
            interval(delta),
          ])
        )
      );
    }
    if (study.id === 'copy-similarity' && study.mushra.pairs.length) {
      lines.push(
        table(
          [
            'Speaker similarity comparison',
            'Listeners',
            'Difference (points)',
            'Paired bootstrap 95%',
          ],
          study.mushra.pairs.map((row) => [
            `${label(row.a)} − ${label(row.b)}`,
            row.n,
            fixed(row.mean),
            interval(row),
          ])
        )
      );
    }
  }
  if (study.abx) {
    lines.push(abxSummary(study));
  }
  if (study.wer || study.cer) {
    lines.push(
      table(
        [
          'Condition',
          'Listeners',
          study.cer ? 'Character error rate' : 'Word error rate',
          'Listener bootstrap 95%',
        ],
        Object.entries(study.cer ?? study.wer).map(([name, row]) => [
          label(name),
          row.n,
          percent(row.mean),
          interval(row, percent),
        ])
      )
    );
  }
  return lines.filter(Boolean).join('\n\n');
}

function speakerTables(data) {
  const { speakers, synthetic } = data.speakers ?? {};
  if (!speakers?.length || !synthetic?.length) {
    return [];
  }
  const rate = ({ edits, total }) => percent(edits / total);
  const movement = synthetic.map(
    ({ id, errors, offsets, movement, fitted }) => [
      id,
      fixed(errors.vocalTractLength),
      fixed(errors.pitch),
      fixed(errors.tenseness),
      fixed(errors.breathiness),
      fixed(errors.speechRate),
      offsets
        .map(
          ({ ipa, name, expected, measured }) =>
            `${ipa} ${name} ${fixed(measured - expected)}`
        )
        .join(', '),
      movement.count,
      fixed(movement.rmse.height),
      fixed(movement.rmse.backness),
      rate(fitted.per),
    ]
  );
  const held = speakers.flatMap(({ training, passes, converged, held }) =>
    held.map((row) => [
      training,
      row.id,
      passes.length,
      converged ? 'yes' : 'no',
      fixed(passes[0]?.distance),
      fixed(passes.at(-1)?.distance),
      fixed(row.mcd),
      fixed(row.lsd),
      rate(row.generic.per),
      rate(row.fitted.per),
      rate(row.fitted.wer ?? row.fitted.cer),
    ])
  );
  return [
    '### Held-out speech and movement',
    provenance(data.provenance.speakers),
    'Fit each synthetic voice on one English passage with three nonzero vowel offsets. Signed errors are fitted minus original. An omitted offset has value zero. Invert another sentence with the fitted head and a 5,000-entry codebook. Tongue RMSE is relative to the channel range over periodic speech frames. The JSON includes all twelve channels. Phone error uses the medium recognizer and the fitted voice.',
    table(
      [
        'Voice',
        'Tract (cm)',
        'Pitch (Hz)',
        'Tenseness',
        'Breathiness',
        'Rate',
        'Offset errors',
        'Frames',
        'Height RMSE',
        'Backness RMSE',
        'PER',
      ],
      movement
    ),
    'For each speaker with multiple golden recordings, fit only the first clip in manifest order. Use a 0.5 s minimum of voiced input. Render the other texts at minimal quality. Recognize their original audio at medium with and without the fitted voice, given the language. All runs use JavaScript. WER uses words except for Mandarin, which uses characters. Pass counts and feature distances refer to the fitting clip. A change in feature distance does not imply a change in recognition accuracy.',
    table(
      [
        'Fit',
        'Held out',
        'Passes',
        'Stable',
        'First distance',
        'Last distance',
        'MCD (dB)',
        'LSD (dB)',
        'Generic PER',
        'Fitted PER',
        'Fitted WER or CER',
      ],
      held
    ),
  ];
}

export function listening(data) {
  const rules = [
    'Headphone listeners must complete a study before screening. Sentence naturalness and ABX also require native speakers. The minimum is 20 screened listeners per study, or more if the pilot calls for it. Underpowered studies cannot decide a goal.',
    'The recording goal passes per language when the 95% Wilson upper bound for correct ABX answers is at most 0.60 and the paired listener bootstrap interval for reference minus studio contains zero. ABX also reports a bootstrap over listeners to account for the repeated answers from each person.',
    'A naturalness improvement requires a positive lower bound for studio minus each network-free comparator. The optional neural (yardstick) condition is reported in points and excluded from decisions.',
    'Intelligibility uses character error rate for Mandarin and word error rate for English, Russian and Hindi. Each listener contributes one rate per condition, pooled across reference units. Intervals bootstrap listeners.',
  ];
  const entries = STUDIES.flatMap((id) => [
    `### ${id}`,
    data.listening[id] ? `[Study files](listening/${id}/report.md).` : '',
    studyTables(data.listening[id]),
  ]);
  const rows = data.copy?.rows ?? [];
  const objective = rows.length
    ? table(
        [
          'Recording',
          'Tier',
          'MCD (dB)',
          'LSD (dB)',
          'f0 RMSE (cents)',
          'Voicing error',
          'Timing (ms)',
          'Phone error rate',
        ],
        rows.map((row) => [
          row.id,
          row.tier,
          fixed(row.mcd),
          fixed(row.lsd),
          fixed(row.f0?.rmseCents),
          percent(row.f0?.vde),
          fixed(row.timingError),
          percent(row.phonemes?.rate),
        ])
      )
    : '**not measured** at the evaluation commit.';
  const { gates, refinement, session } = data.copyStages ?? {};
  return [
    ...rules,
    ...entries,
    '### Objective copies',
    '[Copy synthesis methods and previous measurements](copy-synthesis.md).',
    provenance(data.provenance.copy),
    objective,
    gates?.length &&
      table(
        ['Fit mode', 'Metric', 'Measured', 'Requirement', 'Pass'],
        gates.map(({ mode, metric, measured, comparison, limit, passed }) => [
          mode,
          metric,
          fixed(measured, 4),
          `${comparison} ${fixed(limit, 4)}`,
          passed ? 'yes' : '**no**',
        ])
      ),
    refinement &&
      `Refinement reduced log-spectral distance for ${refinement.improved}/${refinement.total} golden recordings.`,
    session &&
      `The multi-pass session met the distance gate on ${session.passed}/${session.golden} golden recordings and converged for ${session.converged}/${session.synthetic} synthetic voices. It reported ${session.speakerChanges.length} speaker changes and used ${fixed(session.telephoneCpu)} CPU seconds on the telephone check.`,
    Number.isInteger(session?.recovered) &&
      `${session.recovered}/${session.synthetic} synthetic voices met all recovery and uncertainty limits.`,
    ...speakerTables(data),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function publishedRows(entries, recognition) {
  if (!Array.isArray(entries)) {
    throw new TypeError('Published references must be an array');
  }
  return entries.map((entry) => {
    let source;
    try {
      source = new URL(entry.source);
    } catch {
      /* validated below */
    }
    if (
      !source ||
      !['https:', 'http:'].includes(source.protocol) ||
      typeof entry.quote !== 'string' ||
      !entry.quote.trim()
    ) {
      throw new Error(
        `Published number for ${entry.system} needs a source URL and quote`
      );
    }
    for (const field of ['system', 'task', 'data', 'metric', 'retrieved']) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) {
        throw new Error(`Published number needs ${field}`);
      }
    }
    if (!Number.isFinite(entry.value) || typeof entry.neural !== 'boolean') {
      throw new Error(`Invalid published number for ${entry.system}`);
    }
    return { ...entry, comparable: Boolean(recognition?.sets?.[entry.data]) };
  });
}

export function recognitionRows(...sources) {
  const rows = sources.flatMap((source) =>
    Object.entries(source?.sets ?? {}).flatMap(([set, levels]) =>
      Object.entries(levels).map(([level, scores]) => ({
        set,
        level,
        ...scores.rates,
        lang:
          scores.lang ??
          { 'libritts-r-dev-clean': 'en', 'sova-rudevices-test': 'ru' }[set] ??
          set.split('-').at(-1),
        rate: scores.sampleRate,
        skipped: scores.totals?.skipped,
        audioSeconds: scores.totals?.audioSeconds,
      }))
    )
  );
  const narrow = new Set(
    rows
      .filter(({ rate, utterances }) => rate === 8000 && utterances > 0)
      .map(({ lang }) => lang)
  );
  return [
    ...rows,
    ...LANGUAGES.filter((lang) => !narrow.has(lang)).map((lang) => ({
      lang,
      level: '8 kHz',
      missing: true,
    })),
  ];
}

function goldenTables(data) {
  if (!data.recognitionGolden) {
    return [
      'Syllable error and mixed-language recording tests are **not measured**.',
    ];
  }
  const { rows, switches } = data.recognitionGolden;
  const columns = ['kHz', 'Level', 'Input'];
  const scores = ['Timed output', 'Language ID'];
  const settings = (row) => [row.sampleRate / 1000, row.level, row.input];
  const successes = (row) =>
    row.count
      ? [`${row.outputs}/${row.count}`, `${row.right}/${row.count}`]
      : [MISSING, MISSING];
  return [
    '### Golden recordings and constructed language switches',
    provenance(data.provenance.recognitionGolden),
    'Each cell uses the six [golden recordings](../../tests/fixtures/golden/manifest.json) of its language. Transcriptions are provisional. The JavaScript recognizer searches all four languages, either in one call or through the live interface in 20 ms chunks. The stream replays digital input without a physical microphone. Timed output requires text, language, IPA and timed syllables. Language ID uses the highest reported share.',
    'PER, syllable error (SER), WER and CER pool edits over reference units. SER uses the supplied IPA with stress and tone. Mandarin uses character scoring. Rejections count as deletions. Insertions can take rates above 100%.',
    table(
      [...columns, 'Language', 'PER', 'SER', 'WER', 'CER', ...scores],
      rows.map((row) => [
        ...settings(row),
        row.lang,
        ...['per', 'ser', 'wer', 'cer'].map((key) => percent(row[key])),
        ...successes(row),
      ])
    ),
    'The first recording of each language is paired with the first of each other language in both orders, separated by half a second of silence. Both halves must return timed output. For language ID, each half needs a strict majority of words labelled with the correct language. Words are assigned by midpoint. These are constructed switches between speakers. Spontaneous code-switching remains unmeasured.',
    table(
      [...columns, ...scores],
      switches.map((row) => [...settings(row), ...successes(row)])
    ),
  ];
}

export function recognition(data) {
  const entries = data.publishedReferences;
  const rows = data.recognitionRows;
  const columns = [
    'Language',
    'Data',
    'Level',
    'Utterances',
    'Skipped',
    'Audio (min)',
    'PER',
    'Class error',
    'WER',
    'CER',
    'Tone error',
    'Language ID',
    'RTF',
  ];
  return [
    data.recognition
      ? provenance(data.provenance.recognition)
      : 'Low, medium and high recognition levels are **not measured** at the evaluation commit. [Earlier recognition benchmark](recognition-benchmark.md).',
    data.recognitionNarrow && provenance(data.provenance.recognitionNarrow),
    ...(data.recognitionNarrow?.skipped ?? []).map(
      ({ id, reason }) => `8 kHz ${id} skipped (${reason}).`
    ),
    table(
      columns,
      rows.map((row) => [
        row.lang,
        row.set,
        row.level,
        row.missing ? MISSING : row.utterances,
        row.skipped,
        fixed(row.audioSeconds / 60),
        ...['per', 'classErr', 'wer', 'cer', 'toneErr', 'languageRight'].map(
          (name) => percent(row[name])
        ),
        fixed(row.rtf),
      ])
    ),
    data.recognition?.fleursLanguage?.length &&
      `FLEURS medium language identification across the four languages: ${data.recognition.fleursLanguage.right}/${data.recognition.fleursLanguage.length} (${percent(data.recognition.fleursLanguage.right / data.recognition.fleursLanguage.length)}).`,
    data.recognition?.aishell?.length &&
      `AISHELL-3 Mandarin tone error: ${data.recognition.aishell.errors}/${data.recognition.aishell.length} (${percent(data.recognition.aishell.errors / data.recognition.aishell.length)}).`,
    ...goldenTables(data),
    '### Published numbers',
    entries.length
      ? table(
          [
            'System',
            'Neural',
            'Task',
            'Data',
            'Metric',
            'Value',
            'Comparable',
            'Source',
            'Quote',
            'Retrieved',
          ],
          entries.map((entry) => [
            entry.system,
            entry.neural ? 'yes' : 'no',
            entry.task,
            entry.data,
            entry.metric,
            entry.value,
            entry.comparable ? 'yes' : 'no, other data',
            `[Results](${entry.source})`,
            entry.quote,
            entry.retrieved,
          ])
        )
      : MISSING,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function lowest(data) {
  const lines = [];
  if (data.lowest?.cells) {
    lines.push(
      provenance(data.provenance.lowest),
      matrix(data.lowest).join('\n')
    );
    const failed = Object.entries(data.lowest.cells).flatMap(([row, cells]) =>
      Object.entries(cells).flatMap(([column, cell]) =>
        Object.entries(cell.metrics ?? {})
          .filter(([, metric]) => metric.pass === false)
          .map(([metric, { value, limit }]) => [
            row,
            column,
            metric,
            fixed(value),
            fixed(limit),
          ])
      )
    );
    if (failed.length) {
      lines.push(
        table(['Row', 'Column', 'Failed metric', 'Value', 'Limit'], failed)
      );
    }
  } else {
    lines.push('**not measured** at the evaluation commit.');
  }
  if (
    data.publishedLowest?.cells &&
    data.lowest?.commit !== data.publishedLowest.commit
  ) {
    lines.push(
      'Published [lowest-settings certification](lowest-settings.md), with its original matrix.',
      provenance(data.provenance.publishedLowest),
      matrix(data.publishedLowest).join('\n')
    );
  }
  if (data.roundtrip?.length) {
    lines.push(
      'The manual run also measured synthetic telephone round trips. The target is zero word error, or zero character error for Mandarin. Command `npm run test:heavy -- --suite all` (file `roundtrip-sentences.test.js`; also available as `--suite roundtrip`).',
      table(
        ['Language', 'Tier', 'Cases', 'WER', 'CER'],
        data.roundtrip.map(({ lang, tier, cases, wer, cer }) => [
          lang,
          tier,
          cases,
          lang === 'zh' ? '—' : percent(wer),
          percent(cer),
        ])
      )
    );
  }
  return lines.filter(Boolean).join('\n\n');
}

function timingRows(data) {
  const app = data.app?.runs?.app?.js?.metrics;
  const benchmark = data.device;
  return [
    ['App first sound', app?.firstSound, data.provenance.app],
    ['App cold first sound', app?.coldFirstSound, data.provenance.app],
    [
      'benchmarkDevice cpuSeconds',
      benchmark?.cpuSeconds,
      data.provenance.device,
    ],
    [
      'benchmarkDevice longestSlice',
      benchmark?.longestSlice,
      data.provenance.device,
    ],
  ].map(([metric, value, source]) => [
    metric,
    Number.isFinite(value) ? `${fixed(value, 5)} s` : MISSING,
    source ? provenance(source) : '—',
  ]);
}

function rtf(run) {
  return table(
    ['Tier', 'Engine', 'RTF'],
    (run?.rows ?? [])
      .filter(({ task }) => task === 'synthesis')
      .map(({ tier, engine, rtf }) => [tier, engine, fixed(rtf, 5)])
  );
}

export function speed(data) {
  return [
    data.performance
      ? `Evaluation run. ${provenance(data.provenance.performance)}`
      : '**not measured** at the evaluation commit.',
    data.performance && rtf(data.performance),
    data.publishedPerformance &&
      'Newest run in the [published performance history](performance-history.json).',
    data.publishedPerformance &&
      provenance(data.provenance.publishedPerformance),
    data.publishedPerformance && rtf(data.publishedPerformance),
    'RTF is render time divided by audio time. The single-thread rows are JavaScript and Rust, with separate rust-mt rows when recorded.',
    table(['Metric', 'Seconds', 'Provenance'], timingRows(data)),
    data.device?.runner &&
    data.performance?.runner === data.device.runner &&
    data.app?.runner === data.device.runner
      ? `The app, device benchmark and evaluation RTF came from runner \`${data.device.runner}\`.`
      : 'Shared runner for all speed measurements: **not measured**.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
