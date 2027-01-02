// Adapted from the JS template's tool freshness and Python template's
// Dependabot health checks. Only run live reads on scheduled/manual audits.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { githubApi, HttpError, retryRead } from './github-api.mjs';

export async function stuckUpdates(api, repo, now = Date.now()) {
  const stuck = [];
  for (let page = 1; ; page++) {
    const pulls = await api(
      'GET',
      `/repos/${repo}/pulls?state=open&per_page=100&page=${page}`
    );
    if (!Array.isArray(pulls)) {
      throw new Error('Expected a list of open pull requests');
    }
    for (const pull of pulls) {
      if (pull.user?.login !== 'dependabot[bot]') {
        continue;
      }
      const created = Date.parse(pull.created_at);
      if (!Number.isFinite(created) || !Number.isSafeInteger(pull.number)) {
        throw new Error('Invalid Dependabot pull request metadata');
      }
      const banners = (pull.body ?? '').match(
        /Dependabot is rebasing this PR/g
      );
      if (now - created > 14 * 86400000 || banners?.length > 2) {
        stuck.push(pull.number);
      }
    }
    if (pulls.length < 100) {
      return stuck;
    }
  }
}

export function toolPins() {
  const pins = new Set();
  for (const dir of ['.', 'scripts/artifact-transport']) {
    const { packages } = JSON.parse(
      readFileSync(`${dir}/package-lock.json`, 'utf8')
    );
    const tools =
      dir === '.' ? packages[''].devDependencies : packages[''].dependencies;
    for (const name of Object.keys(tools)) {
      pins.add(`${name}@${packages[`node_modules/${name}`].version}`);
    }
  }
  for (const file of readdirSync('.github/workflows').filter((name) =>
    /\.ya?ml$/.test(name)
  )) {
    const workflow = readFileSync(`.github/workflows/${file}`, 'utf8');
    for (const line of workflow.split('\n')) {
      if (/^\s*#/.test(line) || !/\b(?:npx|npm install)\s/.test(line)) {
        continue;
      }
      for (const [, pin] of line
        .split('#')[0]
        .matchAll(/\s((?:@[\w.-]+\/)?[\w.-]+@\d+\.\d+\.\d+)\b/g)) {
        pins.add(pin);
      }
    }
  }
  return pins;
}

export function latestVersion(name, fetchImpl = fetch) {
  return retryRead(async () => {
    const response = await fetchImpl(
      `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`,
      {
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!response.ok) {
      throw new HttpError(response.status, response.statusText);
    }
    const data = await response.json();
    if (
      data.name !== name ||
      typeof data.version !== 'string' ||
      !/^\d+\.\d+\.\d+$/.test(data.version)
    ) {
      throw new Error(`Invalid registry response for ${name}`);
    }
    return data.version;
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const api = githubApi({ token: process.env.GITHUB_TOKEN });
  const stuck = await stuckUpdates(api, process.env.GITHUB_REPOSITORY);
  for (const number of stuck) {
    console.error(
      `Review Dependabot PR #${number} for age (>14 days) or repeated rebases (>2 banners).`
    );
    process.exitCode = 1;
  }
  // A different latest tag can be intentional, e.g. the Playwright image
  // or a release still within the weekly cooldown.
  for (const pin of toolPins()) {
    const name = pin.slice(0, pin.lastIndexOf('@'));
    const latest = await latestVersion(name);
    if (pin !== `${name}@${latest}`) {
      console.log(`Review ${pin} (registry latest ${latest})`);
    }
  }
}
