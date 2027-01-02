/** Decision rules and the goals covered by the two sections of VISION.md. Unlicense. */
import { wilsonInterval } from '../listening-test.mjs';
import { COPY_TIERS } from '../copy-report.mjs';
import { loadManifest } from '../golden.mjs';
import {
  copyFailures,
  InvalidCopyEvidence,
  meetsRefinementLimit,
} from '../../tests/heavy/helpers/copy-gates.js';
import { SOURCES } from './artifacts.mjs';
import { LANGUAGES, MIN_LISTENERS, STUDIES } from './listening.mjs';
import { AUDIO_TIERS } from '../../src/index.js';

export const MET = 'met';
export const NOT_MET = 'not met';
export const MISSING = 'not measured';
export const ABX_MAX = 0.6;

const minimumFor = (study) => Math.max(MIN_LISTENERS, study?.minimum ?? 0);
const enough = (study) =>
  !study?.underpowered &&
  Number.isSafeInteger(study?.listeners) &&
  study.listeners >= minimumFor(study);
const finite = Number.isFinite;
function paired(study, rating) {
  const n = rating?.n ?? study?.listeners;
  return (
    enough(study) &&
    Number.isSafeInteger(n) &&
    n >= minimumFor(study) &&
    n <= study.listeners &&
    finite(rating?.low) &&
    finite(rating?.high) &&
    rating.low <= rating.high
  );
}

function validCounts(row) {
  return (
    Number.isSafeInteger(row?.total) &&
    row.total > 0 &&
    Number.isSafeInteger(row.correct) &&
    row.correct >= 0 &&
    row.correct <= row.total
  );
}
export const fixed = (value, places = 3) =>
  finite(value) ? Number(value.toFixed(places)).toString() : '—';
export const percent = (value) =>
  finite(value) ? `${fixed(value * 100, 1)}%` : '—';
export const interval = (row, format = fixed) =>
  `[${format(row?.low)}, ${format(row?.high)}]`;
export const label = (name) =>
  name === 'neural' ? 'neural (yardstick)' : name;
export const pair = (study, a, b) => {
  const pairs = study?.mushra?.pairs ?? [];
  const direct = pairs.find((row) => row.a === a && row.b === b);
  if (direct) {
    return direct;
  }
  const reverse = pairs.find((row) => row.a === b && row.b === a);
  return (
    reverse && {
      n: reverse.n,
      mean: -reverse.mean,
      low: -reverse.high,
      high: -reverse.low,
    }
  );
};

export function abxSummary(study) {
  const row = study?.abx?.all;
  if (!validCounts(row)) {
    return MISSING;
  }
  const [low, high] = wilsonInterval(row.correct, row.total);
  return `${row.correct}/${row.total} (${percent(row.correct / row.total)}), Wilson 95% ${interval({ low, high }, percent)}, listener bootstrap 95% ${interval(study.abx.listeners, percent)}`;
}

function decision(status = MISSING, evidence = MISSING) {
  return { status, evidence };
}

function recording(lang, data) {
  const abx = data.listening?.[`sota-abx-${lang}`];
  const natural = data.listening?.[`sota-naturalness-${lang}`];
  const rating = pair(natural, 'reference', 'studio');
  const evidence = `ABX ${abxSummary(abx)}. Reference − studio 95% ${interval(rating)} points`;
  const score = abx?.abx?.all;
  if (
    !enough(abx) ||
    !validCounts(score) ||
    score.total !== abx.listeners * 10 ||
    !paired(natural, rating)
  ) {
    return decision(MISSING, evidence);
  }
  const [, high] = wilsonInterval(score.correct, score.total);
  return decision(
    high <= ABX_MAX && rating.low <= 0 && rating.high >= 0 ? MET : NOT_MET,
    evidence
  );
}

function naturalness(id, data) {
  const study = data.listening?.[id];
  if (!study) {
    return decision();
  }
  const required =
    id === 'sota-sounds'
      ? ['espeak-ng', 'klatt', 'pink-trombone', 'vocaltractlab']
      : ['baseline', 'espeak-ng'];
  const comparisons = [
    ...new Set([
      ...required,
      ...(study.mushra?.conditions ?? [])
        .map(({ name }) => name)
        .filter((name) =>
          ['klatt', 'pink-trombone', 'vocaltractlab'].includes(name)
        ),
    ]),
  ].map((name) => ({ name, rating: pair(study, 'studio', name) }));
  const evidence = comparisons
    .map(({ name, rating }) => `${name} ${interval(rating)}`)
    .join(', ');
  const powered = comparisons.every(({ rating }) => paired(study, rating));
  if (!powered) {
    return decision(MISSING, evidence);
  }
  return decision(
    comparisons.every(({ rating }) => rating.low > 0) ? MET : NOT_MET,
    evidence
  );
}

const allStatuses = (list) =>
  list.some((value) => value === NOT_MET)
    ? NOT_MET
    : list.every((value) => value === MET)
      ? MET
      : MISSING;
const allRecordings = (data) => {
  const rows = LANGUAGES.map((lang) => [lang, recording(lang, data)]);
  return decision(
    allStatuses(rows.map(([, result]) => result.status)),
    rows.map(([lang, result]) => `${lang} ${result.status}`).join(', ')
  );
};

function quality(data, compare = false) {
  const tiers = compare
    ? (data.baseline?.settings?.tiers ?? [])
    : AUDIO_TIERS.map(({ name }) => name);
  const expected = tiers.length * LANGUAGES.length;
  const complete = (data.qualityRows ?? []).filter(
    ({ lang, tier, n, values }) =>
      LANGUAGES.includes(lang) &&
      tiers.includes(tier) &&
      n === 6 &&
      ['mcd', 'lsd', 'f0RmseCents', 'f1Percent', 'timingRms'].every((metric) =>
        finite(values?.[metric]?.[compare ? 'delta' : 'value'])
      )
  );
  const measured = new Set(complete.map(({ lang, tier }) => `${lang}/${tier}`))
    .size;
  return decision(
    expected > 0 && measured === expected ? MET : MISSING,
    expected
      ? `${measured}/${expected} full language/tier measurements`
      : MISSING
  );
}

function certified(data, row, column, metric) {
  const score = data.lowest?.cells?.[row]?.[column]?.metrics?.[metric];
  return score && typeof score.pass === 'boolean'
    ? decision(
        score.pass ? MET : NOT_MET,
        `${metric} ${fixed(score.value)} (target ${fixed(score.limit)})`
      )
    : decision();
}

function copy(data) {
  const rows = data.copy?.rows ?? [];
  if (!Array.isArray(rows) || !rows.length) {
    return decision();
  }
  // A limited run can pass its selected cases without measuring the full goal.
  let failed;
  try {
    failed = copyFailures(
      rows,
      loadManifest().utterances,
      COPY_TIERS,
      data.copyThresholds
    );
  } catch (error) {
    if (!(error instanceof InvalidCopyEvidence)) {
      throw error;
    }
    return decision(MISSING, 'Incomplete copy measurements or thresholds');
  }
  return decision(
    failed.length ? NOT_MET : MET,
    `${failed.length}/${rows.length} copy rows missed a gate`
  );
}

function copyFit(data) {
  const failed = data.copyStages?.gates?.find(({ passed }) => !passed);
  return failed
    ? decision(
        NOT_MET,
        `${failed.mode} ${failed.metric} ${fixed(failed.measured, 4)} (target ${failed.comparison} ${fixed(failed.limit, 4)})`
      )
    : certified(data, 'voice-fit', 'quality', 'vocalTractLengthError');
}

function copyPasses(data) {
  const { refinement, session } = data.copyStages ?? {};
  if (!refinement && !session) {
    return decision();
  }
  const limit = data.copyThresholds?.refinementMissRate;
  const missed =
    (session?.golden && session.passed < session.golden) ||
    (refinement && meetsRefinementLimit(refinement, limit) === false);
  return decision(
    missed ? NOT_MET : MISSING,
    [
      refinement &&
        `${refinement.improved}/${refinement.total} recordings improved in LSD`,
      session?.golden &&
        `${session.passed}/${session.golden} met the distance gate`,
    ]
      .filter(Boolean)
      .join('. ')
  );
}

function copyStability(data) {
  const session = data.copyStages?.session;
  return session?.synthetic && session.converged < session.synthetic
    ? decision(
        NOT_MET,
        `${session.converged}/${session.synthetic} synthetic sessions converged`
      )
    : certified(data, 'session', 'quality', 'stable');
}

function copyInversion(data) {
  const controls = data.speakers?.synthetic;
  if (
    !controls?.length ||
    !controls.every(
      (row) =>
        row.movement?.count > 0 &&
        finite(row.movement.rmse?.height) &&
        finite(row.movement.rmse?.backness) &&
        row.fitted?.per?.total > 0 &&
        finite(row.fitted.per.edits)
    )
  ) {
    return decision();
  }
  const average = (key) =>
    fixed(
      controls.reduce((sum, row) => sum + row.movement.rmse[key], 0) /
        controls.length
    );
  const per = controls.map((row) => row.fitted.per);
  const edits = counted(per, 'edits');
  return decision(
    edits > 0 ? NOT_MET : MISSING,
    `Mean height/backness RMSE ${average('height')}/${average('backness')} over ${controls.length} synthetic voices. ${edits} phone edits on ${counted(per, 'total')} held-out phones`
  );
}

function copyTrack(data) {
  const changes = data.copyStages?.session?.speakerChanges;
  const rows = data.speakers?.speakers?.flatMap((speaker) => speaker.held);
  const detail = rows?.length
    ? `. Fitted PER ${percent(
        counted(
          rows.map((row) => row.fitted.per),
          'edits'
        ) /
          counted(
            rows.map((row) => row.fitted.per),
            'total'
          )
      )} on ${rows.length} held-out recordings`
    : '';
  return changes && !changes.some((time) => time >= 12 && time <= 16)
    ? decision(
        NOT_MET,
        `${changes.length} speaker changes detected. Expected one at 12–16 s${detail}`
      )
    : decision();
}

function roundtrip(data) {
  const rows = data.roundtrip ?? [];
  const failed = rows.filter(
    ({ lang, wer, cer }) => (lang === 'zh' ? cer : wer) > 0
  );
  if (failed.length) {
    return decision(
      NOT_MET,
      `${failed.length}/${rows.length} telephone language rows had text errors (target 0%)`
    );
  }
  const failure = certified(data, 'synthesis', 'quality', 'wer8k');
  if (failure.status === NOT_MET) {
    return failure;
  }
  return decision(MISSING, failure.evidence);
}

function heavy({ workflowTiming }) {
  const { all, pullRequest } = workflowTiming ?? {};
  if (!all?.files || !finite(all.seconds)) {
    return decision();
  }
  const manual = `Manual suite ran ${all.files} files in ${all.seconds} s (exit ${all.exitCode})`;
  return pullRequest?.conclusion === 'success' && finite(pullRequest.seconds)
    ? decision(MET, `${manual}. PR checks passed in ${pullRequest.seconds} s`)
    : decision(MISSING, manual);
}

function recognition(data) {
  const rows = (data.recognitionRows ?? []).filter(
    ({ utterances }) => utterances > 0
  );
  return decision(
    MISSING,
    rows.length
      ? `${rows.length} dataset/level rows with partial coverage`
      : MISSING
  );
}

function counted(rows, field) {
  return rows.reduce((sum, row) => sum + row[field], 0);
}

function completeRows(rows) {
  return rows.every((row) => row.count === row.expected);
}

function timedOutput(data) {
  if (!data.recognitionGolden) {
    return recognition(data);
  }
  const { rows, switches } = data.recognitionGolden;
  const checks = [...rows, ...switches];
  const total = counted(checks, 'count');
  const complete = counted(checks, 'outputs');
  if (!total) {
    return recognition(data);
  }
  return decision(
    complete < total ? NOT_MET : MISSING,
    `${complete}/${total} timed outputs on digital recordings and streams. Physical microphone unmeasured`
  );
}

function errorRates(data) {
  const rows = data.recognitionGolden?.rows;
  if (!rows || !completeRows(rows)) {
    return recognition(data);
  }
  return decision(
    MET,
    `${counted(rows, 'count')} scored recordings across ${rows.length} language, level, input and rate combinations at 8 and 16 kHz`
  );
}

function recognitionLanguages(data) {
  const summary = data.recognition?.fleursLanguage;
  const mixed = data.recognitionGolden?.switches;
  const measured =
    mixed && completeRows(mixed) && completeRows(data.recognitionGolden.rows);
  const evidence = measured
    ? `${counted(mixed, 'right')}/${counted(mixed, 'count')} constructed switches correctly identified`
    : 'Mixed speech not measured';
  if (!summary?.length) {
    return measured ? decision(MET, evidence) : recognition(data);
  }
  const fraction = summary.right / summary.length;
  return decision(
    fraction < 0.5 ? NOT_MET : measured ? MET : MISSING,
    `FLEURS medium ${summary.right}/${summary.length} (${percent(fraction)}). Benchmark floor 50%. ${evidence}`
  );
}

function appFirstSound(app) {
  return app?.runs?.app?.js?.metrics?.firstSound;
}

function speed({ performance = {}, app = {}, device = {} }) {
  const firstSound = appFirstSound(app);
  const { cpuSeconds, longestSlice } = device;
  const tiers = new Set(
    (performance.rows ?? [])
      .filter(({ task }) => task === 'synthesis')
      .map(({ tier }) => tier)
  );
  const sameRun =
    performance.runner &&
    performance.runner === app.runner &&
    performance.runner === device.runner;
  const measured = [firstSound, cpuSeconds, longestSlice].every(finite);
  const coverage =
    AUDIO_TIERS.every(({ name }) => tiers.has(name)) && measured && sameRun
      ? 'one device class'
      : 'incomplete same-runner measurements';
  return decision(
    MISSING,
    `${tiers.size || '—'} tiers, first sound ${fixed(firstSound)} s, benchmark ${fixed(cpuSeconds)} s, longest slice ${fixed(longestSlice)} s (${coverage})`
  );
}

const objectiveAndListening = (data) => {
  const tests = LANGUAGES.flatMap((lang) => {
    const study = data.listening?.[`sota-intelligibility-${lang}`];
    const metric = lang === 'zh' ? 'cer' : 'wer';
    const value = study?.[metric]?.studio?.mean;
    return enough(study) && finite(value)
      ? [`${lang} studio ${metric.toUpperCase()} ${percent(value)}`]
      : [];
  });
  return decision(
    tests.length === LANGUAGES.length && data.recognition ? MET : MISSING,
    [`${tests.length}/4 languages with a powered human test`, ...tests].join(
      ', '
    )
  );
};
const allNaturalness = (data) => {
  const rows = LANGUAGES.map((lang) =>
    naturalness(`sota-naturalness-${lang}`, data)
  );
  return decision(
    rows.every((row) => row.status !== MISSING) ? MET : MISSING,
    `${rows.filter((row) => row.status !== MISSING).length}/4 languages with powered comparisons`
  );
};

function measurementSources({
  commit,
  artifacts,
  runs,
  provenance,
  listening,
  workflowTiming,
}) {
  if (!commit || !artifacts) {
    return decision();
  }
  const sources = Object.entries(SOURCES);
  const verified = sources.filter(([name, key]) => {
    const file = artifacts[name];
    const trace = key === 'all' ? workflowTiming?.all : provenance?.[key];
    return (
      trace?.commit === commit &&
      (key === 'all' ? trace.run === file?.run : Boolean(trace.command)) &&
      /^[a-f0-9]{64}$/u.test(file?.sha256) &&
      Object.values(runs ?? {}).includes(file.run)
    );
  });
  const studies = STUDIES.filter((id) => {
    const study = listening?.[id];
    return study?.commit === commit && study.command;
  });
  return decision(
    verified.length === sources.length && studies.length === STUDIES.length
      ? MET
      : MISSING,
    `${verified.length}/${sources.length} measurements matched the archived inputs and commands. ${studies.length}/${STUDIES.length} study definitions matched the evaluation revision and seed`
  );
}

const missing = () => decision();
// One entry per sentence in the two vision sections, plus the individual listening decisions.
export const GOALS = [
  [
    'recording',
    'Speech people cannot distinguish from a real recording',
    'Pass the two blind-test rules in all four languages',
    'b',
    allRecordings,
  ],
  [
    'quality-claim',
    'Support the blind-test naturalness goal with published numbers',
    'Publish and pass the four recording comparisons',
    'b',
    allRecordings,
  ],
  [
    'speaking-modes',
    'Produce every common speech mode',
    'Measure every mode listed in the speaking vision',
    'a',
    missing,
  ],
  [
    'physical-model',
    'Model the physical voice source and tract in 1D and 3D',
    'Validate coupling, turbulence, losses and radiation in both solvers',
    'a',
    missing,
  ],
  [
    'speaking-highlight',
    'Highlight every syllable as it is spoken',
    'Verify alignment for every playing syllable',
    'e',
    missing,
  ],
  [
    'listening-output',
    'Return timed IPA, language and text from recordings or a microphone',
    'Verify all three outputs on recordings and live input, including mixed language',
    'c',
    timedOutput,
  ],
  [
    'listening-modes',
    'Recognise and mark the same modes the simulator produces',
    'Verify every mode shared with synthesis',
    'd',
    missing,
  ],
  [
    'listening-highlight',
    'Highlight every syllable as it is recognised',
    'Verify every highlight against the recognised syllable timing',
    'c',
    missing,
  ],
  [
    'copy-passes',
    'Copy a voice in several mutually refining passes',
    'Measure fit and inversion passes together on real voices',
    'b',
    copyPasses,
  ],
  [
    'copy-fit',
    'Fit the head, folds and articulation habits',
    'Measure all three parameter groups against known parameters',
    'b',
    copyFit,
  ],
  [
    'copy-invert',
    'Invert the fitted voice to recover movements and phonemes',
    'Measure movement and phoneme errors with a fitted voice',
    'b',
    copyInversion,
  ],
  [
    'copy-stability',
    'Refine both estimates until stable',
    'All lowest-settings voice sessions reach stability',
    'b',
    copyStability,
  ],
  [
    'copy-track',
    'Use the fitted voice for synthesis and follow the speaker',
    'Measure synthesis and recognition for held-out speech by the fitted speaker',
    'b',
    copyTrack,
  ],
  [
    'copy-recording',
    'Reproduce real words, timing, melody and voice quality',
    'Pass the copy-synthesis objective gates and publish the blind comparisons',
    'b',
    (data) => {
      const objective = copy(data);
      const heard =
        enough(data.listening?.['copy-abx']) &&
        enough(data.listening?.['copy-similarity']);
      return objective.status === NOT_MET || heard
        ? objective
        : decision(MISSING, objective.evidence);
    },
  ],
  [
    'rust',
    'Ship the Rust core in the browser, CLI and server',
    'Verify the native and default worker engines across the three entry points',
    'e',
    missing,
  ],
  [
    'js-fallback',
    'Keep a JavaScript reference and fallback',
    'Measure both engines and verify automatic fallback in the app',
    'e',
    missing,
  ],
  [
    'startup',
    'Select precision with a silent background startup benchmark',
    'Measure benchmark CPU and longest slice and verify that the UI stays responsive',
    'e',
    ({ device }) =>
      decision(
        MISSING,
        device
          ? `Benchmark ${fixed(device.cpuSeconds)} s CPU, longest slice ${fixed(device.longestSlice)} s. UI responsiveness not measured`
          : MISSING
      ),
  ],
  [
    'adaptive',
    'Adapt precision mid-utterance without clicks or gaps',
    'Measure continuity across every tier transition',
    'e',
    missing,
  ],
  [
    'cores',
    'Use all available cores and run on one core',
    'Measure multicore tiers and certify the applicable single-core matrix cells',
    'd',
    (data) => {
      const cells = Object.values(data.lowest?.cells ?? {}).flatMap(
        Object.values
      );
      const failed = cells.filter(({ status }) => status === 'failed').length;
      return decision(
        failed ? NOT_MET : MISSING,
        cells.length ? `${failed}/${cells.length} cells failed` : MISSING
      );
    },
  ],
  [
    'heavy',
    'Run expensive checks manually and keep PR checks fast',
    'Complete the unbounded all-suite run and record the PR run',
    'a',
    heavy,
  ],
  [
    'speaking-distance',
    'Measure spectral, pitch, formant and timing distance to real speech',
    'Publish the four-language golden-set comparisons',
    'a',
    quality,
  ],
  [
    'speaking-words',
    'Measure intelligibility with people and the recogniser',
    'Publish intelligibility results in all four languages',
    'b',
    objectiveAndListening,
  ],
  [
    'speaking-blind',
    'Measure naturalness in blind comparisons',
    'Run adequately powered four-language tests with real recordings and other synthesisers',
    'b',
    allNaturalness,
  ],
  [
    'speaking-baseline',
    'Compare current acoustic measurements with the first golden baseline',
    'Publish comparisons with the immutable golden-set baseline',
    'a',
    (data) => quality(data, true),
  ],
  [
    'listening-errors',
    'Measure phoneme, syllable, word and character error rates',
    'Publish rates by language and audio setting, including 8 kHz',
    'c',
    errorRates,
  ],
  [
    'listening-language',
    'Measure language identification including mixed speech',
    'Publish per-language and mixed-speech identification accuracy',
    'c',
    recognitionLanguages,
  ],
  [
    'copy-quality',
    'Measure synthetic parameter recovery and real copy distance',
    'Publish known-parameter errors and pass objective copy gates',
    'b',
    copy,
  ],
  [
    'roundtrip',
    'Recover the original text in every language, mode and tier',
    'Word or character error rate of zero for each supported combination',
    'd',
    roundtrip,
  ],
  [
    'speed',
    'Measure RTF, time to first sound and benchmark cost',
    'Measure all tiers by device class with app and benchmark on the same runner',
    'e',
    speed,
  ],
  [
    'provenance',
    'Report every number with its script, data and commit',
    'Every evaluation part has attributable measurements at the evaluation commit',
    'e',
    measurementSources,
  ],
  ...LANGUAGES.flatMap((lang) => [
    [
      `recording-${lang}`,
      `People cannot tell the voice from a recording (${lang})`,
      'ABX Wilson upper ≤ 0.60 and the paired naturalness interval contains zero',
      'b',
      (data) => recording(lang, data),
    ],
    [
      `naturalness-${lang}`,
      `More natural than other network-free synthesisers (${lang})`,
      'Studio minus each network-free comparator has a positive lower 95% bound',
      'b',
      (data) => naturalness(`sota-naturalness-${lang}`, data),
    ],
  ]),
  [
    'naturalness-sounds',
    'More natural than other network-free synthesisers (isolated sounds)',
    'Studio minus each of eSpeak NG, Klatt, Pink Trombone and VocalTractLab has a positive lower 95% bound',
    'b',
    (data) => naturalness('sota-sounds', data),
  ],
];

export function goalResult(goal, data) {
  const entry = GOALS.find(([id]) => id === goal);
  if (!entry) {
    throw new Error(`Unknown evaluation goal: ${goal}`);
  }
  return entry[4](data);
}

export function goalStatus(goal, data) {
  return goalResult(goal, data).status;
}
