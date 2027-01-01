import assert from 'node:assert/strict';
import { describe, it, expect } from 'test-anywhere';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const workflowPath = '.github/workflows/security.yml';
const workflow = existsSync(workflowPath)
  ? readFileSync(workflowPath, 'utf8').replaceAll('\r\n', '\n')
  : '';

function getJobBlock(jobName) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line === `  ${jobName}:`);

  if (start === -1) {
    return '';
  }

  const end = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-zA-Z0-9_-]+:\s*$/.test(line)
  );

  return lines.slice(start, end === -1 ? lines.length : end).join('\n');
}

function listPackageLocks(directory = '.', filename = 'package-lock.json') {
  const locks = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') {
      continue;
    }

    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      locks.push(...listPackageLocks(path, filename));
    } else if (entry.name === filename) {
      locks.push(relative('.', path).replaceAll('\\', '/'));
    }
  }

  return locks.sort();
}

describe('security workflow', () => {
  it('runs on main pushes, pull requests, weekly schedules, and manual dispatches', () => {
    expect(existsSync(workflowPath)).toBe(true);
    expect(workflow).toContain('  push:\n    branches: [main]');
    expect(workflow).toContain('  pull_request:');
    expect(workflow).toContain("    - cron: '0 6 * * 1'");
    expect(workflow).toContain('  workflow_dispatch:');
  });

  it('analyzes JavaScript, GitHub Actions, Rust and Python with CodeQL', () => {
    const codeql = getJobBlock('codeql');

    expect(codeql).toContain('    timeout-minutes: 30');
    expect(codeql).toContain(
      "      group: check-${{ github.workflow }}-${{ (github.event_name == 'pull_request' && github.event.action == 'synchronize' && github.ref) || (github.event_name == 'push' && github.sha) || github.run_id }}-codeql-${{ matrix.language }}\n      cancel-in-progress: ${{ github.event_name == 'pull_request' && github.event.action == 'synchronize' }}"
    );
    expect(codeql).toContain(
      '        language: [javascript-typescript, actions, rust, python]'
    );
    expect(codeql).toContain('      actions: read');
    expect(codeql).toContain('      security-events: write');
    expect(codeql).toContain('uses: actions/checkout@v7');
    expect(codeql).toContain('uses: github/codeql-action/init@v4');
    expect(codeql).toContain('languages: ${{ matrix.language }}');
    expect(codeql).toContain('build-mode: none');
    expect(codeql).toContain('uses: github/codeql-action/analyze@v4');
  });

  it('rejects high-severity dependency changes only on pull requests', () => {
    const dependencyReview = getJobBlock('dependency-review');

    expect(dependencyReview).toContain(
      "    if: github.event_name == 'pull_request'"
    );
    expect(dependencyReview).toContain('    timeout-minutes: 10');
    expect(dependencyReview).toContain('needs: [dependency-graph]');
    expect(dependencyReview).toContain(
      "needs.dependency-graph.outputs.enabled == 'true'"
    );
    expect(dependencyReview).toContain(
      "      group: check-${{ github.workflow }}-${{ (github.event_name == 'pull_request' && github.event.action == 'synchronize' && github.ref) || (github.event_name == 'push' && github.sha) || github.run_id }}-dependency-review\n      cancel-in-progress: ${{ github.event_name == 'pull_request' && github.event.action == 'synchronize' }}"
    );
    expect(dependencyReview).toContain('      pull-requests: write');
    expect(dependencyReview).toContain(
      'uses: actions/dependency-review-action@v5'
    );
    expect(dependencyReview).toContain('          fail-on-severity: high');
    expect(dependencyReview).toContain(
      '          comment-summary-in-pr: on-failure'
    );
  });

  it('probes the graph on every event, requiring it outside PRs', () => {
    const graph = getJobBlock('dependency-graph');
    expect(graph).toContain('scripts/check-dependency-graph.sh');
    expect(graph).toContain(
      "REQUIRE_GRAPH: ${{ github.event_name != 'pull_request' && '1' || '0' }}"
    );
    expect(graph).toContain(
      'BASE_SHA: ${{ github.event.pull_request.base.sha || github.event.before || github.sha }}'
    );
    expect(getJobBlock('pipeline-status')).toContain(
      '      - dependency-graph'
    );
  });

  it('fails closed on high-severity advisories in every npm lock', () => {
    const audit = getJobBlock('npm-audit');
    const directoryList = audit.match(/directory:\s*\[([^\]]+)\]/)?.[1] ?? '';
    const auditedLocks = directoryList
      .split(',')
      .map((directory) => directory.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean)
      .map((directory) =>
        directory === '.'
          ? 'package-lock.json'
          : `${directory}/package-lock.json`
      )
      .sort();

    expect(auditedLocks).toEqual(listPackageLocks());
    expect(audit).toContain('    timeout-minutes: 10');
    expect(audit).toContain('uses: actions/setup-node@v7');
    expect(audit).toContain('node-version: 24');
    expect(audit).toContain('working-directory: ${{ matrix.directory }}');
    expect(audit).toContain(
      'run: node "$GITHUB_WORKSPACE/scripts/npm-audit-report.mjs"'
    );
    expect(audit).toContain('AUDIT_DIR: ${{ matrix.directory }}');
    expect(audit).toContain('AUDIT_LEVEL: high');
  });

  // `--audit-level=high` alone exits 0 on a moderate advisory and
  // says nothing, so the scheduled run was green while four were open.
  it('reports advisories below the gate and fails fixable ones weekly', () => {
    const audit = getJobBlock('npm-audit');
    expect(audit).not.toContain('--audit-level=high');
    expect(audit).toContain(
      "AUDIT_FIXABLE_LEVEL: ${{ github.event_name == 'schedule' && 'moderate' || '' }}"
    );
    expect(workflow).toMatch(/^ {2}schedule:\n {4}- cron: '0 6 \* \* 1'$/m);
  });

  // Only a pull request, which cannot patch a dependency, defers an
  // unfixable high advisory; pushes and the weekly run keep failing on it.
  it('defers unfixable high advisories on pull requests only', () => {
    const audit = getJobBlock('npm-audit');
    const lines = audit.match(/AUDIT_UNFIXABLE_LEVEL: .*/g) ?? [];
    expect(lines).toEqual([
      "AUDIT_UNFIXABLE_LEVEL: ${{ github.event_name == 'pull_request' && 'critical' || '' }}",
    ]);
  });
});

it('excludes historical experiments while scanning shipped examples', () => {
  expect(workflow).toContain('config-file: ./.github/codeql/codeql-config.yml');
  const config = readFileSync('.github/codeql/codeql-config.yml', 'utf8');
  expect(config).toContain('paths-ignore:');
  expect(config).toMatch(/- experiments\b/);
  expect(config).toContain(
    '- docs/case-studies/template-issue-40/rust-template/create-github-release.rs'
  );
  expect(config).toContain(
    '- docs/case-studies/template-issue-41/data/rust-template-check-file-size.rs'
  );
  expect(config).not.toMatch(/- crates/);
  expect(config).not.toMatch(/- examples\b/);
});

// The gate fails only on high advisories, so a moderate one with no patched
// release (GHSA-hp3w-g68c-fv3c in sprintf-js) is kept out by this override.
it('keeps the unpatched sprintf-js advisory out of the example app lock', () => {
  const directory = 'examples/universal-app';
  const manifest = JSON.parse(
    readFileSync(`${directory}/package.json`, 'utf8')
  );
  const { packages } = JSON.parse(
    readFileSync(`${directory}/package-lock.json`, 'utf8')
  );
  const installed = Object.keys(packages).map((path) =>
    path.replace(/^.*node_modules\//, '')
  );

  expect(manifest.overrides?.['global-agent']).toBe('^4.1.3');
  expect(packages['node_modules/global-agent'].version).toMatch(/^4\./);
  expect(installed).not.toContain('roarr');
  expect(installed).not.toContain('sprintf-js');
});

it('requires the RustSec audit of workspace and nested locks', () => {
  const audit = getJobBlock('cargo-audit');
  const setup = audit.indexOf('rustup toolchain install');
  expect(setup).toBeGreaterThan(-1);
  expect(setup).toBeLessThan(audit.indexOf('tool: cargo-audit@'));
  expect(audit).toContain('[[ ! -f "$lock" || -L "$lock" ]]');
  expect(audit).toContain("git ls-files -z -- 'Cargo.lock' '*/Cargo.lock'");
  expect(audit).toContain('cargo audit --file "$lock" --deny warnings');
  expect(getJobBlock('pipeline-status')).toContain('      - cargo-audit');
});

it('covers project locks and container tooling in weekly dependency updates', async () => {
  const { parse } = await import('yaml');
  const { updates } = parse(readFileSync('.github/dependabot.yml', 'utf8'));
  const directories = (ecosystem) => {
    const config = updates.find(
      (item) => item['package-ecosystem'] === ecosystem
    );
    expect(config.schedule.interval).toBe('weekly');
    expect(config.cooldown['default-days']).toBe(7);
    return config.directories ?? [config.directory];
  };
  expect(directories('github-actions')).toContain('/');
  expect(directories('rust-toolchain')).toEqual(['/']);
  expect(directories('docker')).toContain('/');
  // The hosted updater can resolve these packages but rejects the resulting
  // PR under .github (dependabot/dependabot-core#15721).
  for (const directory of directories('npm')) {
    expect(directory).not.toMatch(/^\/\.github(?:\/|$)/);
    expect(existsSync(join('.', directory, 'package.json'))).toBe(true);
  }
  expect(directories('npm').sort()).toEqual(
    listPackageLocks('.', 'package.json')
      .map((file) => `/${file.replace(/(?:^|\/)package\.json$/, '')}`)
      .sort()
  );
  expect(directories('cargo').sort()).toEqual([
    '/',
    '/experiments/issue-24/bench',
  ]);
});

it('checks later pages for stale and repeatedly rebasing Dependabot updates', async () => {
  const { stuckUpdates } =
    await import('../scripts/check-dependency-updates.mjs');
  const bot = {
    user: { login: 'dependabot[bot]' },
    created_at: '2027-01-01T00:00:00Z',
    number: 1,
  };
  const banner = 'Dependabot is rebasing this PR';
  const api = (_, url) =>
    url.endsWith('page=1')
      ? Array(100).fill({ user: { login: 'human' } })
      : [
          bot,
          { ...bot, number: 2, created_at: '2026-12-31T23:59:59Z' },
          { ...bot, number: 3, body: banner.repeat(3) },
        ];
  expect(
    await stuckUpdates(api, 'org/repo', Date.parse('2027-01-15T00:00:00Z'))
  ).toEqual([2, 3]);
  const audit = getJobBlock('npm-audit');
  expect(audit).toContain('pull-requests: read');
  expect(audit).toContain(
    "matrix.directory == '.' && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')"
  );
  expect(audit).toContain('node scripts/check-dependency-updates.mjs');
});

it('compares locked CI tools and workflow pins with the correct npm package', async () => {
  const { toolPins, latestVersion } =
    await import('../scripts/check-dependency-updates.mjs');
  const tools = [...toolPins()];
  for (const name of [
    '@zip.js/zip.js',
    'eslint',
    'secretlint',
    'browser-commander',
  ]) {
    expect(tools.some((pin) => pin.startsWith(`${name}@`))).toBe(true);
  }
  const response = async () => ({
    ok: true,
    json: async () => ({ name: 'eslint', version: '10.0.0' }),
  });
  expect(await latestVersion('eslint', response)).toBe('10.0.0');
  await assert.rejects(latestVersion('other', response), /Invalid registry/);
});
