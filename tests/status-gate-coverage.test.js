import { describe, it, expect } from 'test-anywhere';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { itUnless, noPosixShell, sandboxed } from './helpers/skip.js';

const scriptPath = fileURLToPath(
  new URL('../scripts/check-status-gate-covers-all-jobs.mjs', import.meta.url)
);
const releaseWorkflow = readFileSync(
  '.github/workflows/release.yml',
  'utf8'
).replaceAll('\r\n', '\n');

function runChecker(args, cwd, flags = []) {
  return spawnSync('node', [...flags, scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function writeWorkflow(dir, name, lines) {
  const filePath = path.join(dir, name);
  writeFileSync(filePath, lines.join('\n'));
  return filePath;
}

itUnless(sandboxed)('accepts comments and wrapped needs lists', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gate-coverage-'));
  try {
    for (const needs of [
      [
        '    needs: # checks',
        '      - a # fast',
        '',
        '      # next',
        '      - b',
      ],
      ['    needs: [a, # fast', '      b]'],
    ]) {
      const file = writeWorkflow(dir, 'coverage.yml', [
        'jobs:',
        '  a:',
        '  b:',
        '  pipeline-status:',
        ...needs,
      ]);
      expect(runChecker([file]).status).toBe(0);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('check-status-gate-covers-all-jobs.mjs', () => {
  itUnless(sandboxed)(
    'confirms the shipped release workflow is fully covered',
    () => {
      const result = runChecker(['.github/workflows/release.yml']);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        '.github/workflows/release.yml: pipeline-status covers all 18 other job(s).'
      );
    }
  );

  itUnless(sandboxed)(
    'names the uncovered job when a job is dropped from needs',
    () => {
      const holed = releaseWorkflow
        .split('\n')
        .filter((line) => line !== '      - validate-docs')
        .join('\n');
      const dir = mkdtempSync(path.join(tmpdir(), 'gate-coverage-'));
      const filePath = writeWorkflow(dir, 'holed.yml', holed.split('\n'));

      try {
        const result = runChecker([filePath]);

        expect(result.status).toBe(1);
        expect(result.stderr).toContain(
          `job 'validate-docs' is not in pipeline-status.needs; its failure cannot fail the run`
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  itUnless(sandboxed)(
    'exits 2 when the workflow has no terminal status gate at all',
    () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'gate-coverage-'));
      const filePath = writeWorkflow(dir, 'gateless.yml', [
        'name: Gateless',
        '',
        'on: push',
        '',
        'jobs:',
        '  build:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: "true"',
        '',
      ]);

      try {
        const result = runChecker([filePath]);

        expect(result.status).toBe(2);
        expect(result.stderr).toContain(
          "no 'pipeline-status' job: this workflow has no terminal status gate"
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  itUnless(sandboxed)('accepts a differently named gate via --gate', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gate-coverage-'));
    const filePath = writeWorkflow(dir, 'named.yml', [
      'name: Named gate',
      '',
      'on: push',
      '',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: "true"',
      '  result:',
      '    if: always()',
      '    needs: [build]',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: "true"',
      '',
    ]);

    try {
      const result = runChecker(['--gate', 'result', filePath]);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('result covers all 1 other job(s).');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  itUnless(sandboxed)('parses the flow form of needs', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gate-coverage-'));
    const filePath = writeWorkflow(dir, 'flow.yml', [
      'name: Flow needs',
      '',
      'on: push',
      '',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: "true"',
      '  pipeline-status:',
      '    if: always()',
      '    needs: [build]',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: "true"',
      '',
    ]);

    try {
      const result = runChecker([filePath]);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        'pipeline-status covers all 1 other job(s).'
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('wires the checker into the workflows meta-workflow for every workflow', () => {
    const workflow = readFileSync('.github/workflows/workflows.yml', 'utf8');

    expect(workflow).toContain('check-status-gate-covers-all-jobs.mjs');

    for (const name of readdirSync('.github/workflows').filter((file) =>
      /\.ya?ml$/.test(file)
    )) {
      expect(workflow).toContain(`.github/workflows/${name}`);
    }
  });
});

describe('check-status-gate-covers-all-jobs.mjs shipped coverage', () => {
  itUnless(sandboxed)(
    'confirms every other shipped workflow is fully covered',
    () => {
      const expectedJobs = {
        'links.yml': 'covers all 1 other job(s).',
        'security.yml': 'covers all 5 other job(s).',
        'workflows.yml': 'covers all 6 other job(s).',
        'example-app.yml': 'covers all 8 other job(s).',
        'rerun-unacquired.yml': 'covers all 1 other job(s).',
        'heavy.yml': 'covers all 1 other job(s).',
      };

      for (const [name, message] of Object.entries(expectedJobs)) {
        const result = runChecker([`.github/workflows/${name}`]);

        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`${name}: pipeline-status ${message}`);
      }
    }
  );
});

itUnless(sandboxed, noPosixShell)(
  'requires a successful decision on eligible recovery runs, including when a runner timed out',
  async () => {
    const { parse } = await import('yaml');
    const file = '.github/workflows/rerun-unacquired.yml';
    const { jobs } = parse(readFileSync(file, 'utf8'));
    const gate = jobs['pipeline-status'];
    expect(gate.if).toBe(`always() && ${jobs.rerun.if}`);
    expect(gate.permissions).toEqual({});
    expect(gate.steps[0].env.RESULT).toBe('${{ needs.rerun.result }}');
    for (const result of ['success', 'failure', 'cancelled', 'skipped', '']) {
      const child = spawnSync('bash', ['-c', gate.steps[0].run], {
        env: { ...process.env, RESULT: result },
      });
      expect(child.status).toBe(result === 'success' ? 0 : 1);
    }
  }
);

itUnless(sandboxed)(
  'lets Node drain piped gate diagnostics on every exit path',
  () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gate-output-'));
    try {
      const workflow = writeWorkflow(dir, 'gate.yml', [
        'jobs:',
        '  lint: {}',
        '  pipeline-status:',
        '    needs: lint',
      ]);
      const hole = writeWorkflow(dir, 'gap.yml', [
        'jobs:',
        '  test: {}',
        '  pipeline-status: {}',
      ]);
      for (const [files, status, text] of [
        [[workflow], 0, 'covers all 1'],
        [[hole], 1, "job 'test'"],
        [[], 2, 'Usage:'],
      ]) {
        // A delayed reader only loses output once the OS pipe fills.
        // Trace forced exits to catch the same bug even on a large pipe.
        const {
          stdout,
          stderr,
          status: code,
        } = runChecker(files, dir, ['--trace-exit']);
        expect(code).toBe(status);
        expect(stdout + stderr).toContain(text);
        expect(stderr).not.toContain('Exited the environment with code');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
