/** Analysis and publication validation for studies using the issue 20 harness. Unlicense. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  analyzeResults,
  bootstrapInterval,
  intelligibilityUnit,
  screenListeners,
} from '../listening-test.mjs';
import { errorRate } from '../../src/metrics/text.js';

export const LANGUAGES = ['en', 'ru', 'hi', 'zh'];
export const MIN_LISTENERS = 20;
export const PENDING_CONDITION = 'Pending tester supply';
export const STUDIES = [
  ...LANGUAGES.flatMap((lang) => [
    `sota-naturalness-${lang}`,
    `sota-abx-${lang}`,
  ]),
  'sota-sounds',
  ...LANGUAGES.map((lang) => `sota-intelligibility-${lang}`),
  'copy-abx',
  'copy-similarity',
];
const RESULT_KEYS = [
  'schema',
  'test',
  'listener',
  'seed',
  'date',
  'headphones',
  'nativeLanguage',
  'trials',
];
const RECORD_KEYS = {
  mushra: ['id', 'type', 'order', 'ratings', 'plays', 'seconds'],
  abx: ['id', 'type', 'x', 'answer', 'correct', 'plays', 'seconds'],
  intelligibility: ['id', 'type', 'typed', 'plays', 'seconds'],
};
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const name = /^[a-z0-9][a-z0-9-]*$/u;

function assert(value, message) {
  if (!value) {
    throw new Error(message);
  }
}

function checkKeys(record, keys, context) {
  assert(
    record && typeof record === 'object' && !Array.isArray(record),
    `${context}: expected an object`
  );
  for (const key of Object.keys(record)) {
    assert(keys.includes(key), `${context}: unexpected field "${key}"`);
  }
  assert(
    keys.every((key) => Object.hasOwn(record, key)),
    `${context}: missing result field`
  );
}

function checkTrial(trial, spec, context) {
  assert(spec && trial.type === spec.type, `${context}: unexpected trial`);
  checkKeys(trial, RECORD_KEYS[trial.type], context);
  assert(
    Number.isFinite(trial.seconds) && trial.seconds >= 0,
    `${context}: invalid duration`
  );
  if (trial.type === 'mushra') {
    const keys = spec.conditions;
    assert(
      Array.isArray(trial.order) &&
        new Set(trial.order).size === keys.length &&
        trial.order.length === keys.length &&
        trial.order.every((key) => keys.includes(key)),
      `${context}: invalid presentation order`
    );
    checkKeys(trial.ratings, keys, context);
    checkKeys(
      trial.plays,
      ['reference', ...keys.filter((key) => key !== 'reference')],
      context
    );
    assert(
      keys.every(
        (key) =>
          Number.isFinite(trial.ratings[key]) &&
          trial.ratings[key] >= 0 &&
          trial.ratings[key] <= 100 &&
          isCount(trial.plays[key])
      ),
      `${context}: invalid rating or play count`
    );
  } else if (trial.type === 'abx') {
    checkKeys(trial.plays, ['a', 'b', 'x'], context);
    assert(
      ['a', 'b'].includes(trial.x) &&
        ['a', 'b'].includes(trial.answer) &&
        trial.correct === (trial.x === trial.answer) &&
        Object.values(trial.plays).every(isCount),
      `${context}: invalid ABX answer`
    );
  } else {
    assert(
      typeof trial.typed === 'string' && isCount(trial.plays),
      `${context}: invalid transcription`
    );
  }
}

export function validateResult(result, id, variants, context = id) {
  checkKeys(result, RESULT_KEYS, context);
  assert(
    result.schema === 1 &&
      result.test === id &&
      /^[0-9a-f]{8}$/u.test(result.listener) &&
      isCount(result.seed) &&
      result.seed <= 0xffffffff &&
      /^\d{4}-\d{2}-\d{2}$/u.test(result.date) &&
      typeof result.headphones === 'boolean' &&
      (result.nativeLanguage === null ||
        /^[a-z]{2}$/u.test(result.nativeLanguage)) &&
      Array.isArray(result.trials),
    `${context}: invalid listening result`
  );
  const ids = new Set(result.trials.map((trial) => trial?.id));
  assert(ids.size === result.trials.length, `${context}: repeated trial`);
  const spec = variants.find(
    (variant) =>
      variant.length === ids.size && variant.every((trial) => ids.has(trial.id))
  );
  assert(spec, `${context}: trials must match one complete sentence file`);
  const byId = new Map(spec.map((trial) => [trial.id, trial]));
  for (const trial of result.trials) {
    checkTrial(trial, byId.get(trial.id), context);
  }
}

function specs(study) {
  if (study.trials) {
    return study.trials.map((trial) => ({
      ...trial,
      conditions: Array.isArray(trial.conditions)
        ? trial.conditions
        : Object.keys(trial.conditions ?? {}),
    }));
  } // The two existing copy configurations.
  return study.sentences.flatMap((row) => {
    const type = row.type ?? 'mushra';
    const names = [...(row.tiers ?? []), ...Object.keys(row.extra ?? {})];
    if (type === 'mushra') {
      return [
        {
          id: row.id,
          type,
          conditions: [
            'reference',
            ...(study.id === 'sota-sounds' ? [] : ['anchor35', 'anchor70']),
            ...names,
          ],
        },
      ];
    }
    if (type === 'abx') {
      return [{ id: row.id, type }];
    }
    return names.map((condition) => ({
      id: names.length === 1 ? row.id : `${row.id}-${condition}`,
      type,
      text: row.text,
      condition,
    }));
  });
}

function clusteredAbx(listeners) {
  return bootstrapInterval(
    listeners.map(
      ({ trials }) =>
        trials.filter((trial) => trial.correct === true).length / trials.length
    )
  );
}

function errorsByCondition(listeners, spec, unit) {
  const byId = new Map(spec.map((trial) => [trial.id, trial]));
  const groups = new Map();
  for (const { trials } of listeners) {
    const own = new Map();
    for (const { id, typed } of trials) {
      const { condition, text } = byId.get(id);
      const bucket = own.get(condition) ?? { errors: 0, length: 0 };
      const { distance, referenceLength } = errorRate(text, typed, unit);
      bucket.errors += distance;
      bucket.length += referenceLength;
      own.set(condition, bucket);
    }
    for (const [condition, { errors, length }] of own) {
      const group = groups.get(condition) ?? [];
      group.push(errors / Math.max(1, length));
      groups.set(condition, group);
    }
  }
  return Object.fromEntries(
    [...groups].map(([condition, values]) => [
      condition,
      bootstrapInterval(values),
    ])
  );
}

export function screenedStudy(id, studies, results) {
  const variants = studies.map(specs);
  const all = variants.flat();
  const counted = new Set();
  const lang = /^(?:sota-naturalness|sota-abx)-([a-z]{2})$/u.exec(id)?.[1];
  for (const [file, response] of results) {
    validateResult(response, id, variants, file);
    assert(!counted.has(response.listener), `${file}: repeated listener`);
    counted.add(response.listener);
  }
  const eligible = results
    .map(([, response]) => response)
    .filter(
      (response) =>
        response.headphones && (!lang || response.nativeLanguage === lang)
    );
  const config = { id, trials: all };
  const analysis = analyzeResults(eligible, { config });
  const { kept } = screenListeners(eligible);
  return { eligible, kept, analysis, all };
}

export function analyzeStudy(id, studies, results, minimum = MIN_LISTENERS) {
  const { eligible, kept, analysis, all } = screenedStudy(id, studies, results);
  const suite = all[0]?.type;
  const unit = intelligibilityUnit(id);
  return {
    id,
    command: `node scripts/state-of-the-art-report.mjs --heavy reports/heavy # reads listening/${id}/results/*.json`,
    type: suite,
    received: results.length,
    eligible: eligible.length,
    listeners: analysis.listeners,
    minimum,
    underpowered: analysis.listeners < minimum,
    mushra: suite === 'mushra' ? analysis.mushra : undefined,
    abx:
      suite === 'abx'
        ? { ...analysis.abx, listeners: clusteredAbx(kept) }
        : undefined,
    [unit === 'char' ? 'cer' : 'wer']:
      suite === 'intelligibility'
        ? errorsByCondition(kept, all, unit)
        : undefined,
  };
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function loadListening(folder, commit) {
  if (!existsSync(folder)) {
    return {};
  }
  const data = {};
  for (const id of STUDIES) {
    const dir = join(folder, id);
    const file = join(dir, 'sentences.json');
    const resultsDir = join(dir, 'results');
    if (!existsSync(file)) {
      assert(!existsSync(resultsDir), `${id}: results require sentences.json`);
      continue;
    }
    assert(name.test(id), `${id}: invalid study id`);
    const study = readJson(file);
    const files = ['sentences-b.json', 'sentences-c.json'].map((entry) =>
      join(dir, entry)
    );
    const variants = [study, ...files.filter(existsSync).map(readJson)];
    assert(
      variants.every((variant) => variant.id === id),
      `${id}: invalid test id`
    );
    const results = existsSync(resultsDir)
      ? readdirSync(resultsDir)
          .filter((entry) => entry.endsWith('.json'))
          .sort()
          .map((entry) => {
            const path = join(resultsDir, entry);
            return [path, readJson(path)];
          })
      : [];
    const pinned = variants.every(
      (variant) => variant.commit === commit && variant.seed === 1
    );
    if (results.length) {
      assert(
        pinned,
        `${id}: result stimuli must name the evaluation commit and seed 1`
      );
      const manifest = join(dir, 'conditions.md');
      const conditions = existsSync(manifest) && readFileSync(manifest, 'utf8');
      const hashes = join(dir, 'stimuli.sha256');
      assert(
        conditions &&
          conditions.trim() &&
          !conditions.includes(PENDING_CONDITION) &&
          existsSync(hashes) &&
          readFileSync(hashes, 'utf8').trim(),
        `${id}: published responses require complete conditions.md and stimuli.sha256`
      );
      assert(
        variants.every((variant) => specs(variant).length),
        `${id}: empty study`
      );
      assert(
        !id.startsWith('sota-abx-') || study.sentences.length === 10,
        `${id}: an ABX study needs ten recordings`
      );
    }
    const pilot = join(dir, 'pilot.json');
    const minimum = existsSync(pilot) ? readJson(pilot).minimum : MIN_LISTENERS;
    assert(
      Number.isSafeInteger(minimum) && minimum >= MIN_LISTENERS,
      `${id}: invalid pilot minimum`
    );
    data[id] = analyzeStudy(id, variants, results, minimum);
    if (pinned) {
      data[id].commit = commit;
    }
  }
  return data;
}

/** Minimum completed study size from the sample standard deviation of a three-person pilot. */
export function pilotSize(differences) {
  assert(
    differences.length >= 3 && differences.every(Number.isFinite),
    'Pilot needs at least three paired listener differences'
  );
  const mean =
    differences.reduce((sum, value) => sum + value, 0) / differences.length;
  const sd = Math.sqrt(
    differences.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
      (differences.length - 1)
  );
  const minimum = Math.max(
    MIN_LISTENERS,
    Math.ceil((((1.96 + 0.84) * sd) / 10) ** 2)
  );
  return { sd, minimum, invite: Math.max(24, Math.ceil(minimum * 1.2)) };
}
