import assert from 'node:assert/strict';
import { describe, it } from 'test-anywhere';
import { checkReleaseIdentity } from '../scripts/check-release-identity.mjs';
import { checkStoredAnalysis } from '../scripts/check-stored-analysis.mjs';

describe('registry and analysis identities', () => {
  it('rejects an inherited npm name even after a fork changes its URL', () => {
    const pkg = {
      name: 'voice-simulator',
      repository: { url: 'git+https://github.com/konard/voice-simulator.git' },
    };
    checkReleaseIdentity(pkg, 'Konard/voice-simulator');
    assert.throws(
      () => checkReleaseIdentity(pkg, 'other/project'),
      /owned npm package/
    );
    pkg.repository = 'https://github.com/other/project';
    assert.throws(
      () => checkReleaseIdentity(pkg, 'other/project'),
      /owned npm package/
    );
    checkReleaseIdentity({ ...pkg, name: 'other' }, 'other/project');
  });

  it('requires the stored SARIF upload to be clean and match the analyzed commit on every page', async () => {
    const row = { sarif_id: 'upload', commit_sha: 'sha', error: '' };
    const run = (last) =>
      checkStoredAnalysis(
        async (method, path) => {
          assert.equal(method, 'GET');
          assert.match(path, /sarif_id=upload&per_page=100&page=[12]$/);
          return path.endsWith('1') ? Array(100).fill(row) : [last];
        },
        'owner/repo',
        'upload',
        'sha'
      );
    await run(row);
    for (const patch of [
      { error: 'partial' },
      { commit_sha: 'stale' },
      { sarif_id: 'other' },
    ]) {
      await assert.rejects(
        run({ ...row, ...patch }),
        /Invalid stored analysis/
      );
    }
    await assert.rejects(
      checkStoredAnalysis(async () => [], 'owner/repo', 'upload', 'sha'),
      /Missing stored/
    );
  });
});
