import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Fail before requesting registry credentials if a fork inherited the
// upstream package or the manifest points provenance at another repository.
export function checkReleaseIdentity(pkg, repository) {
  const repo = repository?.toLowerCase();
  const url = (pkg.repository?.url ?? pkg.repository ?? '')
    .toLowerCase()
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');
  if (
    !repo ||
    !pkg.name ||
    url !== `https://github.com/${repo}` ||
    (pkg.name === 'voice-simulator' && repo !== 'konard/voice-simulator')
  ) {
    throw new Error(
      'Choose an owned npm package and matching GitHub repository before publishing.'
    );
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  checkReleaseIdentity(
    JSON.parse(readFileSync('package.json', 'utf8')),
    process.env.GITHUB_REPOSITORY
  );
}
