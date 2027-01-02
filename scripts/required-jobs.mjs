import { pathToFileURL } from 'node:url';

function flag(outputs, key) {
  const value = outputs?.[key];
  if (!['true', 'false'].includes(value)) {
    throw new Error(`Missing or invalid selection output ${key}`);
  }
  return value === 'true';
}

function securityJobs(needs, pr) {
  const jobs = ['codeql', 'dependency-graph', 'npm-audit', 'cargo-audit'];
  const graph = needs['dependency-graph']?.outputs;
  if (flag(graph, 'enabled')) {
    if (graph.state !== 'enabled') {
      throw new Error('Inconsistent graph state');
    }
    if (pr) {
      jobs.push('dependency-review');
    }
  } else if (!pr || graph.state !== 'disabled') {
    throw new Error('Unconfirmed dependency graph decision');
  }
  return jobs;
}

function manualJobs(jobs, env) {
  jobs.push('test-compilation');
  if (env.RELEASE_MODE === 'changeset-pr') {
    jobs.push('changeset-pr');
  } else if (['checks', 'instant'].includes(env.RELEASE_MODE)) {
    jobs.push('test', 'rust', 'simulation', 'validate-docs');
    if (env.RELEASE_MODE === 'instant') {
      jobs.push('instant-release');
    }
  } else {
    throw new Error('Unknown release mode');
  }
}

function changeJobs(jobs, needs, env) {
  const event = env.GITHUB_EVENT_NAME;
  const outputs = needs['detect-changes']?.outputs;
  const code = flag(outputs, 'any-code-changed');
  const metadata = flag(outputs, 'release-metadata-changed');
  const inputs = flag(outputs, 'test-input-changed');
  const full =
    env.PR_ACTION === 'ready_for_review' ||
    (event === 'push' && (code || metadata));
  jobs.push('detect-changes');
  if (flag(outputs, 'js-changed') || full) {
    jobs.push('test-compilation');
  }
  if (flag(outputs, 'docs-changed') || full) {
    jobs.push('validate-docs');
  }
  const native = code || full;
  if (native || inputs) {
    jobs.push('test');
  }
  if (native) {
    jobs.push('rust', 'simulation');
  }

  publicationJobs(jobs, event, native, code || metadata);
}

function publicationJobs(jobs, event, native, publishable) {
  if (event === 'pull_request') {
    jobs.push('version-check');
    if (native) {
      jobs.push('docker-build');
    }
    if (publishable) {
      jobs.push('changeset-check');
    }
  } else if (event === 'push') {
    if (publishable) {
      jobs.push('release');
    }
  } else {
    throw new Error('Unknown release event');
  }
}

function verifyPublication(needs) {
  for (const id of ['release', 'instant-release']) {
    if (needs[id]?.result !== 'success') {
      continue;
    }
    const { outputs } = needs[id];
    const expected =
      id === 'instant-release' || flag(outputs, 'should_release');
    if (expected) {
      if (!flag(outputs, 'published') || !outputs.published_version?.trim()) {
        throw new Error(`Missing publication evidence from ${id}`);
      }
    } else if (outputs.published) {
      throw new Error('Unexpected publication after a no-op decision');
    }
  }
}

// Check the jobs actually selected for this event independently of their
// workflow conditions. A skipped job has no failing steps for GitHub to see.
export function requiredJobs(needs, env) {
  const event = env.GITHUB_EVENT_NAME;
  const pr = event === 'pull_request';
  const manual = event === 'workflow_dispatch';
  if (env.STATUS_POLICY === 'security') {
    return securityJobs(needs, pr);
  }
  if (env.STATUS_POLICY !== 'release') {
    throw new Error('Unknown status policy');
  }
  const jobs = ['release-preflight', 'lint', 'check-file-line-limits'];
  if (manual) {
    manualJobs(jobs, env);
  } else {
    changeJobs(jobs, needs, env);
  }
  verifyPublication(needs);
  if (
    ['release', 'instant-release'].some(
      (id) => needs[id]?.outputs?.published === 'true'
    )
  ) {
    jobs.push('docker-publish-config');
    if (flag(needs['docker-publish-config']?.outputs, 'enabled')) {
      jobs.push('docker-publish-build', 'docker-publish');
    }
  }
  return jobs;
}

// Only a failed prerequisite explains a skip. The gate separately fails
// every failed job, even if it was not selected by the event policy.
const fastChecks = ['lint', 'test-compilation', 'check-file-line-limits'];
const publication = [
  ...fastChecks,
  'release-preflight',
  'test',
  'rust',
  'simulation',
  'validate-docs',
];
const prerequisites = new Map([
  ['test', [...fastChecks, 'changeset-check']],
  ['changeset-pr', fastChecks],
  ['release', publication],
  ['instant-release', publication],
  ['docker-publish-build', ['docker-publish-config']],
  ['docker-publish', ['docker-publish-build']],
  ['dependency-review', ['dependency-graph']],
  ['web-build', ['wasm-build']],
  ['desktop-package', ['wasm-build']],
  ['android-build', ['wasm-build']],
  ['ios-build', ['wasm-build']],
  ['preview-regen', ['preview-tools', 'wasm-build']],
  ['pages-deploy', ['web-build']],
]);

function failures(needs, job) {
  return (prerequisites.get(job) ?? []).flatMap((id) => {
    if (needs[id]?.result === 'failure') {
      return [id];
    }
    return needs[id]?.result === 'skipped' ? failures(needs, id) : [];
  });
}

function reportSkips(needs, required) {
  for (const job of required.split(/\s+/).filter(Boolean)) {
    if (!Object.hasOwn(needs, job)) {
      console.log(job);
    } else if (needs[job]?.result === 'skipped') {
      const blockers = [...new Set(failures(needs, job))];
      if (!blockers.length) {
        console.log(job);
        continue;
      }
      const title =
        prerequisites.get(job) === publication ? 'Publication' : 'Job';
      console.error(
        `::notice title=${title} blocked::${job} skipped after failure of ${blockers.join(', ')}`
      );
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const needs = JSON.parse(process.env.NEEDS_JSON);
  if (process.argv[2] === '--skipped') {
    reportSkips(needs, process.env.REQUIRED_SUCCESS_JOBS ?? '');
  } else {
    console.log(requiredJobs(needs, process.env).join(' '));
  }
}
