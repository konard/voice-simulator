#!/usr/bin/env bun

/**
 * Validate changeset for CI - ensures exactly one valid changeset is added by the PR
 *
 * Key behavior:
 * - Validates modified entries separately from the required addition
 * - Uses git diff to compare PR head against base branch
 * - Validates that the PR adds exactly one changeset with proper format
 * - Fails on unavailable comparisons; local scanning requires ALLOW_LOCAL_CHANGESET_SCAN=true
 */

import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

import { parseChangesetEntry } from './changeset-entry.mjs';
import { getChangesetDir, getJsRoot, parseJsRootConfig } from './js-paths.mjs';
import { readPackageInfo } from './package-info.mjs';
import { printUntrusted } from './github-actions-log.mjs';
import {
  getPrComparison,
  getPrChanges,
  isTrustedReleasePr,
} from './pr-comparison.mjs';

/** Directory scanning is an explicit local mode, never a CI fallback. */
function getAddedChangesetFiles(changesetDir, jsRoot, packageName) {
  if (process.env.PR_AUTHOR === 'dependabot[bot]') {
    console.log('Skipping changeset validation for dependabot[bot]');
    return null;
  }
  if (process.env.ALLOW_LOCAL_CHANGESET_SCAN === 'true') {
    if (
      process.env.CI ||
      process.env.GITHUB_ACTIONS ||
      process.env.GITHUB_EVENT_NAME
    ) {
      throw new Error('Local changeset scanning is forbidden in CI');
    }
    console.log('Explicit local mode: scanning the changeset directory');
    return existsSync(changesetDir)
      ? readdirSync(changesetDir).filter(
          (file) => file.endsWith('.md') && file !== 'README.md'
        )
      : [];
  }
  const changes = getPrChanges(getPrComparison());
  if (isTrustedReleasePr()) {
    console.log('Skipping changeset validation for a trusted release PR');
    return null;
  }
  const packageRoot = jsRoot.replaceAll('\\', '/').replace(/^\.\//, '');
  const prefix =
    packageRoot === '.' ? '' : `${packageRoot.replace(/\/$/, '')}/`;
  const packagePaths = changes
    .flatMap((change) =>
      change.oldPath ? [change.oldPath, change.path] : [change.path]
    )
    .filter(
      (path) => path.startsWith(prefix) || path.startsWith('.github/workflows/')
    )
    .map((path) =>
      path.startsWith(prefix) ? path.slice(prefix.length) : path
    );
  const ignored = [
    'docs/',
    'examples/',
    'experiments/',
    'dev/log/',
    '.changeset/',
  ];
  const requiresChangeset = packagePaths.some(
    (path) =>
      !path.endsWith('.md') && !ignored.some((dir) => path.startsWith(dir))
  );
  const changesetPrefix = `${changesetDir.replaceAll('\\', '/').replace(/^\.\//, '')}/`;
  const entries = changes.filter(
    ({ status, path }) =>
      status !== 'D' &&
      path.startsWith(changesetPrefix) &&
      path.endsWith('.md') &&
      path !== `${changesetPrefix}README.md`
  );
  for (const { status, path } of entries) {
    if (status !== 'A') {
      parseChangesetEntry(readFileSync(path, 'utf8'), packageName);
    }
  }
  const added = entries
    .filter(({ status }) => status === 'A')
    .map((change) => change.path.slice(changesetPrefix.length));
  if (!requiresChangeset && added.length === 0) {
    console.log(
      'Documentation-only or excluded package paths: no changeset required'
    );
    return null;
  }
  return added;
}

function main() {
  console.log('Validating changesets added by this PR...');
  const jsRootConfig = parseJsRootConfig();
  const jsRoot = getJsRoot({ jsRoot: jsRootConfig, verbose: true });
  const changesetDir = getChangesetDir({ jsRoot });
  const { name: packageName } = readPackageInfo({ jsRoot });
  console.log(`Package: ${packageName}`);

  // Get changeset files added in this PR
  const addedChangesetFiles = getAddedChangesetFiles(
    changesetDir,
    jsRoot,
    packageName
  );
  if (addedChangesetFiles === null) {
    return 0;
  }
  const changesetCount = addedChangesetFiles.length;

  console.log(`Found ${changesetCount} changeset file(s) added by this PR`);
  if (changesetCount > 0) {
    console.log('Added changesets:');
    addedChangesetFiles.forEach((file) => console.log(`  - ${file}`));
  }

  // Ensure exactly one changeset file was added
  if (changesetCount === 0) {
    console.error(
      "::error::No changeset found in this PR. Please add a changeset by running 'npm run changeset' and commit the result."
    );
    return 1;
  } else if (changesetCount > 1) {
    console.error(
      `::error::Multiple changesets found in this PR (${changesetCount}). Each PR should add exactly ONE changeset.`
    );
    console.error('::error::Found changeset files added by this PR:');
    addedChangesetFiles.forEach((file) => console.error(`  ${file}`));
    console.error(
      '\n::error::Please combine these into a single changeset or remove the extras.'
    );
    return 1;
  }

  // Validate the single changeset file
  const changesetFile = join(changesetDir, addedChangesetFiles[0]);
  console.log(`Validating changeset: ${changesetFile}`);

  const content = readFileSync(changesetFile, 'utf8');
  let validation;
  try {
    validation = parseChangesetEntry(content, packageName);
  } catch (error) {
    console.error(`::error::${error.message}`);
    printUntrusted(content, { stream: process.stderr });
    return 1;
  }

  console.log('Changeset validation passed');
  console.log(`   Type: ${validation.type}`);
  console.log('   Description:');
  printUntrusted(validation.description);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error('Error during changeset validation:', error.message);
  if (process.env.DEBUG) {
    console.error('Stack trace:', error.stack);
  }
  process.exitCode = 1;
}
