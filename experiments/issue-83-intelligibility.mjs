/** Render the additional intelligibility studies. Upload only project audio. Unlicense. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { loadConfig } from '../scripts/listening-test.mjs';

const root = resolve('docs/reports/listening');
const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const { conditions } = read('sources.json');
const source = resolve(process.argv[2] ?? '..');
const dest = resolve(process.argv[3] ?? 'reports/heavy');
const assets = resolve('reports/evaluation-assets');
const out = resolve('reports/evaluation-listening');
const version = execFileSync('espeak-ng', ['--version'], { encoding: 'utf8' });
console.log(version);
mkdirSync(dest, { recursive: true });
const ids = ['ru', 'hi', 'zh'].map((lang) => `sota-intelligibility-${lang}`);
const run = (...args) =>
  execFileSync(
    process.execPath,
    [
      'scripts/prepare-evaluation-listening.mjs',
      '--source',
      source,
      '--assets',
      assets,
      '--out',
      out,
      ...args,
    ],
    { stdio: 'inherit' }
  );
run('--define', '--picks', join(root, 'sources.json'));
for (const id of ids) {
  const { voice, version: expected } = conditions[id]['espeak-ng'];
  assert.ok(version.includes(expected.split(' ')[0]));
  const forms = ['', '-b', '-c'];
  const files = new Set();
  for (const suffix of forms) {
    const { sentences } = read(`${id}/sentences${suffix}.json`);
    for (const { text, extra } of sentences) {
      const relative = extra?.['espeak-ng'];
      if (!relative) {
        continue;
      }
      assert.match(
        relative,
        /^external\/sus-(?:ru|hi|zh)-\d\d\/espeak-ng\.wav$/u
      );
      assert.ok(!files.has(relative));
      files.add(relative);
      const target = join(assets, relative);
      mkdirSync(dirname(target), { recursive: true });
      execFileSync('espeak-ng', ['-v', voice, '-w', target, '--', text]);
    }
  }
  assert.equal(files.size, 20);
  run('--build', id);
  for (const suffix of forms) {
    const dir = join(out, id + suffix);
    const { trials } = loadConfig(join(dir, 'config.js'));
    assert.equal(trials.length, 20);
    for (const trial of trials) {
      assert.equal(trial.type, 'intelligibility');
      const wav = readFileSync(join(dir, trial.audio));
      assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
      assert.ok(wav.subarray(44).some((byte) => byte !== 0));
    }
  }
  copyFileSync(join(root, id, 'stimuli.sha256'), join(dest, `${id}.sha256`));
}
run(
  '--zip',
  join(dest, 'intelligibility-ru-hi-zh.zip'),
  ...ids.flatMap((id) => ['--include', id])
);
