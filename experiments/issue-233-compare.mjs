// Compare all tracked objects with the recursive Git Trees responses.
// Usage from the repository root: node experiments/issue-233-compare.mjs [revision]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';

const output = 'dev/log/issues/233/pulls/234/data';
const baseline = '5e353a83d38284d269853caf3f15225419ae681b';
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', process.argv[2] || 'HEAD').trim();
const languages = ['js', 'rust', 'python'];

function localTree(ref) {
  const files = new Map();
  for (const line of git('ls-tree', '-rz', ref).split('\0').filter(Boolean)) {
    const [info, path] = line.split('\t');
    const [mode, , sha] = info.split(' ');
    files.set(path, `${mode} ${sha}`);
  }
  return files;
}

function templateTree(language) {
  const { truncated, tree } = JSON.parse(
    gunzipSync(readFileSync(`${output}/${language}-tree.json.gz`))
  );
  if (truncated || !tree.length) {
    throw new Error(`Incomplete tree for ${language}`);
  }
  return new Map(
    tree
      .filter((entry) => entry.type !== 'tree')
      .map(({ path, mode, sha }) => [path, `${mode} ${sha}`])
  );
}

const local = localTree(revision);
const trees = { baseline: localTree(baseline), local };
for (const language of languages) {
  trees[language] = templateTree(language);
}
const paths = Array.from(
  new Set(Object.values(trees).flatMap((files) => Array.from(files.keys())))
).sort();
const ciPath = /^(?:\.github\/|scripts\/|\.husky\/|[^/]+$)/;
const verdict = (path, tree) => {
  const file = local.get(path);
  if (!file) {
    return tree.has(path) ? 'template-only' : '-';
  }
  if (!tree.has(path)) {
    return 'local-only';
  }
  return file === tree.get(path) ? 'identical' : 'different';
};
const records = [
  [
    'path',
    ...Object.keys(trees),
    ...languages.map((lang) => `${lang} vs local`),
  ],
];
for (const path of paths) {
  records.push([
    path,
    ...Object.values(trees).map((tree) => tree.get(path) ?? '-'),
    ...languages.map((lang) => verdict(path, trees[lang])),
  ]);
}
const tsv = (rows) => `${rows.map((row) => row.join('\t')).join('\n')}\n`;
writeFileSync(`${output}/all-files.tsv.gz`, gzipSync(tsv(records)));
writeFileSync(
  `${output}/pipeline.tsv.gz`,
  gzipSync(tsv(records.filter(([path]) => ciPath.test(path))))
);
console.log({ baseline, revision, paths: paths.length, local: local.size });
for (const language of languages) {
  for (const [scope, included] of [
    ['all', paths],
    ['pipeline', paths.filter((path) => ciPath.test(path))],
  ]) {
    const counts = {};
    for (const path of included) {
      const decision = verdict(path, trees[language]);
      if (decision !== '-') {
        counts[decision] = (counts[decision] ?? 0) + 1;
      }
    }
    console.log(language, scope, counts);
  }
}
