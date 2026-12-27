/** Check the committed publication without a network, render or listener. Unlicense. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'test-anywhere';
import { susSentences } from '../scripts/listening-test.mjs';
import { SOURCES } from '../scripts/sota/artifacts.mjs';
import { GOALS, goalStatus } from '../scripts/sota/goals.mjs';
import { LANGUAGES, loadListening } from '../scripts/sota/listening.mjs';
import { AUDIO_TIERS } from '../src/index.js';

const reports = 'docs/reports';
const read = (name) => readFileSync(`${reports}/${name}`, 'utf8');
const report = JSON.parse(read('state-of-the-art.json'));
const evaluation = JSON.parse(read('evaluation.json'));

describe('published evaluation', () => {
  it('covers each golden set once at every tier, with the selected engine', () => {
    expect(report.commit).toBe(evaluation.commit);
    expect(report.seed).toBe(1);
    const historical = ['baseline', 'publishedLowest', 'publishedPerformance'];
    for (const [key, row] of Object.entries(report.provenance)) {
      if (!historical.includes(key)) {
        expect(row.commit).toBe(report.commit);
      }
      expect(Boolean(row.command)).toBe(true);
    }
    const pairs = report.qualityRows.map(({ lang, tier, n }) => [
      lang,
      tier,
      n,
    ]);
    expect(pairs.sort()).toEqual(
      LANGUAGES.flatMap((lang) =>
        AUDIO_TIERS.map(({ name }) => [lang, name, 6])
      ).sort()
    );
  });

  it('attributes every archived measurement and rejects incomplete sources', () => {
    expect(goalStatus('provenance', report)).toBe('met');
    expect(evaluation.artifacts.commit).toBe(report.commit);
    for (const name of Object.keys(SOURCES)) {
      const { suite, sha256 } = evaluation.artifacts.files[name];
      expect(report.artifacts[name]).toEqual({
        run: evaluation.runs[suite],
        sha256,
      });
    }
    const artifacts = { ...report.artifacts };
    delete artifacts.roundtrip;
    expect(goalStatus('provenance', { ...report, artifacts })).toBe(
      'not measured'
    );
    expect(goalStatus('provenance', { ...report, listening: {} })).toBe(
      'not measured'
    );
  });

  it('covers the full recording matrix and separates speaker fitting from scoring', () => {
    const { rows, switches } = report.recognitionGolden;
    expect(rows.length).toBe(48);
    expect(switches.length).toBe(12);
    expect(rows.every((row) => row.count === 6)).toBe(true);
    expect(switches.every((row) => row.count === 12)).toBe(true);
    const { speakers, synthetic } = report.speakers;
    expect(synthetic.length).toBe(3);
    expect(speakers.length).toBe(5);
    const fitted = new Set(speakers.map((speaker) => speaker.training));
    const held = speakers.flatMap((speaker) => speaker.held);
    expect(new Set(held.map((row) => row.id)).size).toBe(14);
    expect(held.every((row) => !fitted.has(row.id))).toBe(true);
  });

  it('links the same open questions from Markdown, JSON and README', () => {
    const markdown = read('state-of-the-art.md');
    const readme = readFileSync('README.md', 'utf8').split(
      '<!-- evaluation-goals -->'
    )[1];
    expect(report.goals.map((row) => row.id)).toEqual(GOALS.map(([id]) => id));
    for (const row of report.goals) {
      if (row.status !== 'met') {
        expect(row.issue).toBe(evaluation.gaps[row.id]);
        expect(
          /^https:\/\/github\.com\/konard\/voice-simulator\/issues\/\d+$/u.test(
            row.issue
          )
        ).toBe(true);
        expect(markdown).toContain(row.issue);
        expect(readme).toContain(row.issue);
      }
    }
    expect(
      readFileSync('docs/VISION.md', 'utf8')
        .split('\n')
        .find((line) => line.startsWith('| Evidence '))
    ).toContain('reports/state-of-the-art.md');
  });

  it('rotates each intelligibility prompt through the three conditions once', () => {
    const assets = new Set();
    for (const lang of ['en', 'ru', 'hi', 'zh']) {
      const id = `sota-intelligibility-${lang}`;
      const forms = ['', '-b', '-c'].map((suffix) =>
        JSON.parse(read(`listening/${id}/sentences${suffix}.json`))
      );
      const prompts = susSentences({ lang });
      for (const form of forms) {
        expect(form.id).toBe(id);
        expect(form.commit).toBe(report.commit);
        expect(form.seed).toBe(1);
        expect(form.sentences.map((row) => row.text)).toEqual(prompts);
      }
      for (let i = 0; i < prompts.length; i++) {
        const conditions = forms.flatMap(({ sentences }) => {
          const { extra, tiers, lang: language } = sentences[i];
          expect(language).toBe(lang);
          if (extra) {
            assets.add(extra['espeak-ng']);
          }
          return [...tiers, ...Object.keys(extra ?? {})];
        });
        expect(conditions.sort()).toEqual(['espeak-ng', 'studio', 'telephone']);
      }
    }
    expect(assets.size).toBe(80);
  });

  it('recomputes screening and verifies the project stimulus inventory', () => {
    const studies = loadListening(`${reports}/listening`, report.commit);
    expect(Object.keys(studies).length).toBe(15);
    const paths = new Set();
    for (const [id, study] of Object.entries(studies)) {
      const dir = `listening/${id}`;
      const published = report.listening[id];
      expect(published.listeners).toBe(study.listeners);
      expect(published.underpowered).toBe(study.listeners < study.minimum);
      if (published.underpowered) {
        expect(read(`${dir}/report.md`)).toContain('Underpowered');
      }
      const definition = JSON.parse(read(`${dir}/sentences.json`));
      expect(definition.commit).toBe(report.commit);
      expect(definition.seed).toBe(1);
      expect(read(`${dir}/conditions.md`).trim().length > 0).toBe(true);
      for (const line of read(`${dir}/stimuli.sha256`).trim().split(/\r?\n/u)) {
        const [hash, path] = line.split('  ');
        expect(/^[0-9a-f]{64}$/u.test(hash)).toBe(true);
        const variants = id.startsWith('sota-intelligibility-')
          ? [id, `${id}-b`, `${id}-c`]
          : [id];
        expect(
          variants.some((folder) => path.startsWith(`${folder}/stimuli/`))
        ).toBe(true);
        expect(paths.has(path)).toBe(false);
        paths.add(path);
      }
    }
    expect(paths.size).toBe(319);
  });
});
