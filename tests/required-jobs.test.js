import { describe, expect, it } from 'test-anywhere';
import { requiredJobs } from '../scripts/required-jobs.mjs';
import { greenBase } from '../scripts/green-base.mjs';

const select = (event, changes = {}, extra = {}) =>
  requiredJobs(
    {
      'detect-changes': {
        outputs: {
          'any-code-changed': 'false',
          'release-metadata-changed': 'false',
          'js-changed': 'false',
          'docs-changed': 'false',
          'test-input-changed': 'false',
          ...changes,
        },
      },
    },
    { STATUS_POLICY: 'release', GITHUB_EVENT_NAME: event, ...extra }
  );

describe('workflow selection', () => {
  it('tests examples without publishing them', () => {
    const jobs = select('push', { 'test-input-changed': 'true' });
    expect(jobs).toContain('test');
    expect(jobs).not.toContain('release');
  });
  it('requires runtime and native checks when ready and on a metadata-only release', () => {
    const ready = select('pull_request', {}, { PR_ACTION: 'ready_for_review' });
    const push = select('push', { 'release-metadata-changed': 'true' });
    for (const job of ['test', 'rust', 'simulation']) {
      expect(ready).toContain(job);
      expect(push).toContain(job);
    }
    expect(ready).toContain('docker-build');
    expect(push).toContain('release');
  });
  it('separates verification from manual publication', () => {
    const jobs = select('workflow_dispatch', {}, { RELEASE_MODE: 'checks' });
    expect(jobs).toContain('test');
    expect(jobs).not.toContain('instant-release');
    expect(jobs).not.toContain('changeset-pr');
  });
  it('rejects a successful release that silently missed publication', () => {
    const env = {
      STATUS_POLICY: 'release',
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      RELEASE_MODE: 'instant',
    };
    const check = (outputs) =>
      requiredJobs(
        {
          'instant-release': { result: 'success', outputs },
          'docker-publish-config': { outputs: { enabled: 'false' } },
        },
        env
      );
    expect(() => check({})).toThrow();
    expect(() => check({ published: 'true' })).toThrow();
    expect(check({ published: 'true', published_version: '1.2.3' })).toContain(
      'docker-publish-config'
    );
  });
  it('distinguishes a verified no-op on main from missing release outputs', () => {
    const outputs = {
      'any-code-changed': 'true',
      'test-input-changed': 'false',
      'release-metadata-changed': 'false',
      'js-changed': 'true',
      'docs-changed': 'false',
    };
    const check = (decision) =>
      requiredJobs(
        {
          'detect-changes': { outputs },
          release: { result: 'success', outputs: decision },
        },
        { STATUS_POLICY: 'release', GITHUB_EVENT_NAME: 'push' }
      );
    expect(() => check({})).toThrow();
    expect(() => check({ should_release: 'true' })).toThrow();
    expect(check({ should_release: 'false' })).not.toContain(
      'docker-publish-config'
    );
  });
  it('requires a confirmed graph decision before skipping review', () => {
    const env = {
      STATUS_POLICY: 'security',
      GITHUB_EVENT_NAME: 'pull_request',
    };
    const jobs = (state) =>
      requiredJobs(
        {
          'dependency-graph': {
            outputs: { state, enabled: String(state === 'enabled') },
          },
        },
        env
      );
    expect(jobs('enabled')).toContain('dependency-review');
    expect(jobs('disabled')).not.toContain('dependency-review');
    expect(() => jobs('unknown')).toThrow();
  });
  it('ignores successful runs newer than the event when widening a push', () => {
    const before = 'a'.repeat(40),
      head = 'b'.repeat(40),
      older = 'c'.repeat(40),
      newer = 'd'.repeat(40);
    const run = (cmd, args) => {
      if (cmd === 'gh') {
        return JSON.stringify([head, newer, older]);
      }
      if (args[2] === newer) {
        throw new Error('not an ancestor');
      }
      return '';
    };
    expect(greenBase('release', before, head, 'owner/repo', run)).toBe(older);
  });
});
