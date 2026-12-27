#!/usr/bin/env node
/** Plan, render and package the public listening studies. Unlicense. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as datasets from './datasets.mjs';
import {
  LANGUAGES,
  PENDING_CONDITION,
  pilotSize,
  screenedStudy,
} from './sota/listening.mjs';

const docs = resolve('docs/reports/listening');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, value) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const copyIds = ['copy-abx', 'copy-similarity'];
const synths = ['espeak-ng', 'klatt', 'pink-trombone', 'vocaltractlab'];
const speech = ['studio', 'medium', 'telephone'];
const words = ['studio', 'telephone', 'espeak-ng'];
const optional = ['klatt', 'vocaltractlab', 'neural'];
const audioPath = (id, condition) => `external/${id}/${condition}.wav`;
const extra = (id, names) =>
  Object.fromEntries(names.map((name) => [name, audioPath(id, name)]));
const goldenEntry = (row) => ({
  id: row.id,
  lang: row.lang,
  text: row.text,
  reference: `golden/${row.file}`,
});
const safeName = /^[a-z][a-z0-9-]*$/u;

function ensure(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function definitions(harness, root, picks, commit) {
  const { utterances } = read(
    join(root, 'tests/fixtures/golden/manifest.json')
  );
  const study = (id, title, sentences) => ({
    id,
    title,
    commit,
    seed: 1,
    sentences,
  });
  const result = LANGUAGES.flatMap((lang) => {
    const naturalnessId = `sota-naturalness-${lang}`;
    const golden = utterances
      .filter((row) => row.lang === lang)
      .map(goldenEntry);
    const abx = [
      ...golden,
      ...(picks.abx?.[lang] ?? []).map((clip) => {
        ensure(
          safeName.test(clip.id) &&
            !golden.some(({ id }) => id === clip.id) &&
            clip.text,
          'Invalid ABX excerpt'
        );
        return {
          id: clip.id,
          lang,
          text: clip.text,
          clip,
          reference: `recordings/${clip.id}.wav`,
        };
      }),
    ];
    return [
      [
        study(
          naturalnessId,
          `Sentence naturalness (${lang})`,
          golden.map((row) => ({
            ...row,
            tiers: speech,
            extra: extra(row.id, [
              'baseline',
              'espeak-ng',
              ...optional.filter(
                (name) => picks.conditions?.[naturalnessId]?.[name]
              ),
            ]),
          }))
        ),
      ],
      [
        study(
          `sota-abx-${lang}`,
          `Recording comparison (${lang})`,
          abx.map((row) => ({
            ...row,
            type: 'abx',
            tiers: [],
            extra: { studio: `fitted/${row.id}.wav` },
          }))
        ),
      ],
    ];
  });
  const sounds = Object.entries({
    a: 'a',
    i: 'i',
    u: 'u',
    ama: 'ama',
    asa: 'asa',
  }).flatMap(([id, text]) => {
    const clip = picks.sounds?.[id];
    if (!clip) {
      return [];
    }
    return [
      {
        id,
        text,
        lang: 'en',
        clip,
        reference: `recordings/${id}.wav`,
        tiers: [],
        ipa: true,
        ...(id.length === 1 ? { seconds: 1 } : {}),
        extra: {
          studio: `fitted/${id}-studio.wav`,
          minimal: `fitted/${id}-minimal.wav`,
          ...extra(id, synths),
        },
      },
    ];
  });
  result.push([study('sota-sounds', 'Vowels and short sequences', sounds)]);

  for (const lang of LANGUAGES) {
    const sentences = harness.susSentences({
      count: 20,
      seed: 1,
      words: read(resolve(`examples/listening-test/sus.${lang}.json`)),
    });
    const variants = [0, 1, 2].map((variant) =>
      study(
        `sota-intelligibility-${lang}`,
        lang === 'en'
          ? 'Word intelligibility (English)'
          : `Intelligibility (${lang})`,
        sentences.map((text, index) => {
          const condition = words[(index + variant) % words.length];
          const prefix = lang === 'en' ? 'sus' : `sus-${lang}`;
          const item = `${prefix}-${String(index + 1).padStart(2, '0')}`;
          const id = `${item}-${condition}`;
          return {
            id,
            text,
            lang,
            type: 'intelligibility',
            tiers: condition === 'espeak-ng' ? [] : [condition],
            ...(condition === 'espeak-ng'
              ? { extra: extra(item, [condition]) }
              : {}),
          };
        })
      )
    );
    result.push(variants);
  }
  for (const id of copyIds) {
    const config = harness.loadConfig(
      join(root, 'examples/listening-test', `${id}.config.js`)
    );
    result.push([
      {
        ...config,
        commit,
        seed: 1,
      },
    ]);
  }
  return result;
}

const conditionHeader =
  '| Condition | Tool | Version | Voice | Command |\n| --- | --- | --- | --- | --- |';
function copyConditions(commit, build) {
  return [
    [
      'reference / original / anchor',
      'Golden fixture',
      commit,
      'LibriVox reader',
      build,
    ],
    [
      'copy / default',
      'make-copy-stimuli.mjs',
      commit,
      'Fitted / default physical voice',
      'node scripts/make-copy-stimuli.mjs --engine js',
    ],
  ];
}

function suppliedCondition(source, id, name) {
  const required = ['tool', 'version', 'voice', 'command'];
  const row = source?.[id]?.[name];
  if (row) {
    ensure(
      required.every(
        (field) => typeof row[field] === 'string' && row[field].trim()
      ),
      `${id}/${name} needs a tool, version, voice and command`
    );
  }
  return [
    name === 'neural' ? 'neural (yardstick)' : name,
    ...(row
      ? required.map((key) => row[key])
      : [name, PENDING_CONDITION, PENDING_CONDITION, PENDING_CONDITION]),
  ];
}

function studyConditions(studies, source, build) {
  const [{ id, commit }] = studies;
  const rows = [];
  const entries = studies.flatMap(({ sentences }) => sentences);
  const supplied = new Set(
    entries.flatMap((entry) => Object.keys(entry.extra ?? {}))
  );
  const tiers = new Set(entries.flatMap((entry) => entry.tiers ?? []));
  if (!entries.length && id === 'sota-sounds') {
    synths.forEach((name) => supplied.add(name));
  }
  const intelligibility = id.includes('intelligibility');
  const abx = id.includes('abx');
  if (!intelligibility) {
    rows.push([
      'reference',
      'Golden fixture or registered source',
      commit,
      'Public-domain or CC0 speaker',
      build,
    ]);
  }
  if (!abx && !intelligibility && id !== 'sota-sounds') {
    rows.push([
      'anchor35 / anchor70',
      'listening-test.mjs',
      commit,
      'Filtered reference',
      build,
    ]);
  }
  for (const tier of [
    ...tiers,
    ...['studio', 'minimal'].filter(
      (name) =>
        supplied.delete(name) || (id === 'sota-sounds' && !entries.length)
    ),
  ]) {
    rows.push([
      tier,
      'voice-simulator',
      commit,
      abx
        ? 'Multi-pass fit to the reference (minVoiced 0.25 s)'
        : 'Default physical voice',
      build,
    ]);
  }
  return [
    ...rows,
    ...Array.from(supplied, (name) => suppliedCondition(source, id, name)),
  ];
}

function conditions(studies, source) {
  const [{ id, commit, trials }] = studies;
  const build = `node scripts/prepare-evaluation-listening.mjs --source <main-checkout> --build ${id}`;
  const rows = trials
    ? copyConditions(commit, build)
    : studyConditions(studies, source, build);
  const format = (row) =>
    `| ${row.map((value) => value.replaceAll('|', '\\|').replace(/\s*\n\s*/gu, ' ')).join(' | ')} |`;
  return `# Conditions for ${id}\n\n${conditionHeader}\n${rows.map(format).join('\n')}\n`;
}

const variantFile = (index) =>
  ['sentences.json', 'sentences-b.json', 'sentences-c.json'][index];

function writeDefinitions(groups, picks) {
  for (const studies of groups) {
    const dir = join(docs, studies[0].id);
    mkdirSync(dir, { recursive: true });
    studies.forEach((study, index) =>
      write(join(dir, variantFile(index)), study)
    );
    writeFileSync(
      join(dir, 'conditions.md'),
      conditions(studies, picks.conditions)
    );
    if (!existsSync(join(dir, 'stimuli.sha256'))) {
      writeFileSync(join(dir, 'stimuli.sha256'), '');
    }
  }
}

function allowedSource(clip, lang) {
  const entry = datasets.findEntry(datasets.loadRegistry(), clip.dataset);
  ensure(
    ['Public-Domain', 'CC0-1.0'].includes(entry.licence),
    `${clip.dataset} is not public domain or CC0`
  );
  ensure(
    entry.languages.includes(lang),
    `${clip.dataset} is not registered for ${lang}`
  );
  if (clip.start !== undefined || clip.end !== undefined) {
    ensure(
      Number.isFinite(clip.start) &&
        Number.isFinite(clip.end) &&
        clip.start >= 0 &&
        clip.end > clip.start &&
        clip.end - clip.start <= 30,
      'Use start and end seconds for an excerpt of at most 30 seconds'
    );
  }
}

async function recording(entry, root, assets, api) {
  if (!entry.clip) {
    return resolve(root, 'tests/fixtures', entry.reference);
  }
  const clip = entry.clip;
  allowedSource(clip, entry.lang);
  const target = join(assets, entry.reference);
  if (existsSync(target)) {
    return target;
  }
  await datasets.fetchDataset(clip.dataset);
  const files = datasets.readDataset(clip.dataset);
  const file =
    files.find(({ id }) => id === clip.file) ??
    (files.length === 1 && !clip.file ? files[0] : null);
  ensure(file, `Missing recording ${clip.file} in ${clip.dataset}`);
  mkdirSync(resolve(target, '..'), { recursive: true });
  const excerpt = clip.start !== undefined;
  execFileSync('ffmpeg', [
    '-v',
    'error',
    ...(excerpt ? ['-ss', String(clip.start)] : []),
    '-i',
    file.audioPath,
    ...(excerpt ? ['-t', String(clip.end - clip.start)] : []),
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    target,
  ]);
  const { samples, sampleRate } = api.decodeAudio(readFileSync(target));
  ensure(
    samples.length <= 30 * sampleRate,
    `${clip.file} is longer than 30 seconds`
  );
  return target;
}

function renderSound(entry, tier, api, reference) {
  const options = { lang: entry.lang, tier, seed: 1, ipa: entry.ipa };
  if (entry.type === 'abx') {
    const fit = api.copyVoice(reference.samples, reference.sampleRate, {
      languages: [entry.lang],
      minVoiced: 0.25,
      seed: 1,
    });
    ensure(fit.voice, `${entry.id}: the voice session produced no speaker fit`);
    const { head, articulationOffsets } = api.loadVoice(fit.voice);
    options.head = head;
    options.articulationOffsets = articulationOffsets;
  }
  if (!entry.seconds) {
    return api.synthesize(entry.text, options);
  }
  // Generate a continuous vowel then take exactly one second from its center.
  const sustained = api.synthesize(`${entry.text}ː`, {
    ...options,
    head: { speechRate: 0.5, durationLongVowel: 2, durationOpenFinal: 2 },
  });
  const vowel = sustained.plan.segments.find(
    ({ token }) => token?.kind === 'vowel'
  );
  ensure(
    vowel?.duration >= entry.seconds,
    `Cannot generate a sustained ${entry.text}`
  );
  const offset = Math.round(
    (vowel.start + (vowel.duration - entry.seconds) / 2) * sustained.sampleRate
  );
  const length = Math.round(entry.seconds * sustained.sampleRate);
  return {
    ...sustained,
    samples: sustained.samples.subarray(offset, offset + length),
  };
}

async function materialize(entry, root, assets, api) {
  const reference =
    entry.reference && (await recording(entry, root, assets, api));
  const extraFiles = { ...entry.extra };
  if (entry.seconds) {
    checkDuration(reference, entry.seconds, api);
  }
  for (const [name, path] of Object.entries(extraFiles)) {
    const target = resolve(assets, path);
    if (path.startsWith('fitted/')) {
      mkdirSync(resolve(target, '..'), { recursive: true });
      const decoded = api.decodeAudio(readFileSync(reference));
      const result = renderSound(entry, name, api, decoded);
      writeFileSync(
        target,
        api.encodeWav(result.samples, result.sampleRate, { bitDepth: 16 })
      );
      console.log(`${entry.id}: fitted ${name}`);
    }
    ensure(existsSync(target), `Missing supplied condition: ${path}`);
    if (entry.seconds) {
      checkDuration(target, entry.seconds, api);
    }
    extraFiles[name] = target;
  }
  return { ...entry, reference, extra: extraFiles };
}

function checkDuration(file, seconds, api) {
  const { samples, sampleRate } = api.decodeAudio(readFileSync(file));
  ensure(
    samples.length === seconds * sampleRate,
    `${file} must be ${seconds} second(s)`
  );
}

function ownPaths(study) {
  const files = [study.volume ?? 'stimuli/volume.wav'];
  if (copyIds.includes(study.id)) {
    for (const trial of study.trials) {
      const paths =
        trial.type === 'abx' ? [trial.b] : Object.values(trial.conditions);
      files.push(
        ...paths.filter((path) =>
          /^stimuli\/(?:copy|default)-[a-z]+-\d+\.wav$/u.test(path)
        )
      );
    }
  } else {
    for (const entry of study.sentences) {
      for (const name of [
        ...(entry.tiers ?? []),
        ...Object.keys(entry.extra ?? {}).filter((name) =>
          entry.extra[name].startsWith('fitted/')
        ),
      ]) {
        files.push(`stimuli/${entry.id}/${name}.wav`);
      }
    }
  }
  return [...new Set(files)].sort();
}

const buildName = (study, variant) =>
  variant ? `${study.id}-${String.fromCharCode(97 + variant)}` : study.id;

function renderProjectSpeech(study, dir, harness, api) {
  const { STIMULUS, VOLUME_SECONDS, pinkNoise, scaleToRms } = harness;
  const { sampleRate, bitDepth } = STIMULUS;
  const write = (file, samples) => {
    const target = join(dir, 'stimuli', file);
    mkdirSync(resolve(target, '..'), { recursive: true });
    writeFileSync(
      target,
      api.encodeWav(scaleToRms(samples), sampleRate, { bitDepth })
    );
  };
  for (const entry of study.sentences) {
    for (const tier of entry.tiers) {
      const audio = api.synthesize(entry.text, {
        tier,
        lang: entry.lang,
        seed: 1,
      });
      write(
        `${entry.id}/${tier}.wav`,
        api.resample(audio.samples, audio.sampleRate, sampleRate)
      );
    }
    console.log(`${entry.id}: rendered project conditions`);
  }
  write('volume.wav', pinkNoise(VOLUME_SECONDS, sampleRate, 1));
}

async function buildStudy(
  study,
  variant,
  { root, assets, out, harness, api, projectOnly }
) {
  const built = buildName(study, variant);
  const dir = join(out, built);
  if (copyIds.includes(study.id)) {
    if (!existsSync(join(dir, 'config.js'))) {
      execFileSync(
        process.execPath,
        ['scripts/make-copy-stimuli.mjs', '--engine', 'js', '--out', out],
        { cwd: root, stdio: 'inherit' }
      );
    }
  } else if (projectOnly) {
    ensure(study.sentences.length, `${study.id} has no verified references`);
    renderProjectSpeech(study, dir, harness, api);
  } else {
    if (study.id.startsWith('sota-abx-')) {
      ensure(
        study.sentences.length === 10,
        `${study.id} needs four verified public-domain or CC0 excerpts in addition to the six golden recordings`
      );
    }
    ensure(study.sentences.length, `${study.id} has no verified references`);
    ensure(
      !readFileSync(join(docs, study.id, 'conditions.md'), 'utf8').includes(
        PENDING_CONDITION
      ),
      `${study.id} still needs external conditions and their provenance`
    );
    const sentences = [];
    for (const entry of study.sentences) {
      sentences.push(await materialize(entry, root, assets, api));
    }
    const config = harness.buildStimuli(
      { ...study, sentences },
      dir,
      console.log
    );
    if (study.id === 'sota-sounds') {
      for (const { conditions } of config.trials) {
        for (const anchor of Object.keys(harness.ANCHORS)) {
          delete conditions[anchor];
        }
      }
      writeFileSync(join(dir, 'config.js'), harness.configSource(config));
    }
    for (const name of ['app.js', 'index.html', 'styles.css']) {
      copyFileSync(
        join(root, 'examples/listening-test', name),
        join(dir, name)
      );
    }
  }
  return ownPaths(study).map((file) => {
    const bytes = readFileSync(join(dir, file));
    return [
      `${built}/${file}`,
      createHash('sha256').update(bytes).digest('hex'),
    ];
  });
}

function pack(out, zip, selected) {
  const entries = readdirSync(docs, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory()
  );
  const files = [];
  const pending = new Set(selected);
  for (const { name } of entries) {
    if (selected && !selected.includes(name)) {
      continue;
    }
    const hashes = join(docs, name, 'stimuli.sha256');
    if (!existsSync(hashes)) {
      continue;
    }
    const allowed = new Set(
      [0, 1, 2].flatMap((index) => {
        const file = join(docs, name, variantFile(index));
        if (!existsSync(file)) {
          return [];
        }
        const study = read(file);
        return ownPaths(study).map(
          (path) => `${buildName(study, index)}/${path}`
        );
      })
    );
    for (const line of readFileSync(hashes, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)) {
      const [, sha, file] =
        /^([a-f0-9]{64}) {2}([a-z0-9/-]+\.wav)$/u.exec(line) ?? [];
      ensure(file, `Invalid stimulus hash in ${name}`);
      ensure(
        allowed.has(file),
        `${file} is not a project stimulus for ${name}`
      );
      const actual = createHash('sha256')
        .update(readFileSync(join(out, file)))
        .digest('hex');
      ensure(actual === sha, `Hash mismatch for ${file}`);
      files.push(file);
      pending.delete(name);
    }
  }
  ensure(!pending.size, `Missing stimuli for ${[...pending].join(', ')}`);
  ensure(files.length, 'No verified project stimuli to package');
  ensure(!existsSync(zip), `Archive already exists: ${basename(zip)}`);
  execFileSync('zip', ['-X', zip, ...new Set(files)], { cwd: out });
}

function pilot(study, folder) {
  const id = study[0].id;
  const files = readdirSync(folder).filter((file) => file.endsWith('.json'));
  const responses = files.map((file) => [file, read(join(folder, file))]);
  const { kept, analysis } = screenedStudy(id, study, responses);
  ensure(kept.length >= 3, 'Pilot needs three screened listeners');
  const comparisons = analysis.mushra?.pairs ?? [];
  const targets = comparisons.map(({ a, b }) => {
    const differences = kept.map((result) => {
      const scores = result.trials.filter(
        (trial) =>
          Number.isFinite(trial.ratings?.[a]) &&
          Number.isFinite(trial.ratings?.[b])
      );
      return (
        scores.reduce(
          (sum, trial) => sum + trial.ratings[a] - trial.ratings[b],
          0
        ) / scores.length
      );
    });
    return { a, b, ...pilotSize(differences.filter(Number.isFinite)) };
  });
  console.log(
    JSON.stringify(
      {
        listeners: kept.length,
        minimum: Math.max(20, ...targets.map(({ minimum }) => minimum)),
        invite: Math.max(24, ...targets.map(({ invite }) => invite)),
        comparisons: targets,
      },
      null,
      2
    )
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      source: { type: 'string', default: '.' },
      picks: { type: 'string' },
      assets: { type: 'string', default: 'reports/evaluation-assets' },
      out: { type: 'string', default: 'reports/evaluation-listening' },
      define: { type: 'boolean' },
      build: { type: 'string' },
      'project-only': { type: 'boolean' },
      zip: { type: 'string' },
      include: { type: 'string', multiple: true },
      pilot: { type: 'string' },
    },
  });
  const root = resolve(values.source);
  const out = resolve(values.out);
  const assets = resolve(values.assets);
  const { commit } = read(resolve(docs, '..', 'evaluation.json'));
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  ensure(actual === commit, `--source must be checked out at ${commit}`);
  const imported = (file) => import(pathToFileURL(join(root, file)).href);
  const harness = await imported('scripts/listening-test.mjs');
  if (values.define) {
    const picks = values.picks ? read(values.picks) : {};
    writeDefinitions(definitions(harness, root, picks, commit), picks);
  }
  if (values.build) {
    ensure(safeName.test(values.build), 'Invalid study ID');
    ensure(
      !values['project-only'] || values.build.startsWith('sota-naturalness-'),
      '--project-only requires a sentence naturalness study'
    );
    const dir = join(docs, values.build);
    const studies = [0, 1, 2]
      .map((index) => join(dir, variantFile(index)))
      .filter(existsSync)
      .map(read);
    ensure(studies.length, `No sentence definitions for ${values.build}`);
    if (values.pilot) {
      return pilot(studies, values.pilot);
    }
    const api = await imported('src/index.js');
    const hashes = [];
    for (const [index, study] of studies.entries()) {
      hashes.push(
        ...(await buildStudy(study, index, {
          root,
          assets,
          out,
          harness,
          api,
          projectOnly: values['project-only'],
        }))
      );
    }
    writeFileSync(
      join(dir, 'stimuli.sha256'),
      hashes.map(([file, sha]) => `${sha}  ${file}\n`).join('')
    );
  }
  if (values.zip) {
    pack(out, resolve(values.zip), values.include);
  }
}

await main();
