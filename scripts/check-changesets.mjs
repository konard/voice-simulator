#!/usr/bin/env node

/**
 * Check for pending changeset files
 *
 * This script checks for pending changeset files in the .changeset directory
 * and outputs the count and status for use in GitHub Actions workflow
 * conditions. A pending changeset must declare the current package and a valid
 * bump type in changeset frontmatter; stray Markdown docs are ignored.
 *
 * Usage:
 *   node scripts/check-changesets.mjs
 *
 * Outputs (written to GITHUB_OUTPUT):
 *   - has_changesets: 'true' if there are pending changesets
 *   - changeset_count: number of changeset files found
 */

import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { parseChangesetEntry } from './changeset-entry.mjs';
import { getChangesetDir, getJsRoot, parseJsRootConfig } from './js-paths.mjs';
import { readPackageInfo } from './package-info.mjs';

/**
 * Write output to GitHub Actions output file
 * @param {string} name - Output name
 * @param {string} value - Output value
 */
function setOutput(name, value) {
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile) {
    appendFileSync(outputFile, `${name}=${value}\n`);
  }
  console.log(`${name}=${value}`);
}

/**
 * Count changeset files in the .changeset directory
 * @param {string} changesetDir
 * @param {string} packageName
 * @returns {number} Number of changeset files found
 */
function countChangesetFiles(changesetDir, packageName) {
  if (!existsSync(changesetDir)) {
    return 0;
  }

  const changesetFiles = readdirSync(changesetDir).filter((file) => {
    if (!file.endsWith('.md') || file === 'README.md') {
      return false;
    }
    const content = readFileSync(join(changesetDir, file), 'utf8');
    try {
      return (
        parseChangesetEntry(content, packageName, { discovery: true }) !== null
      );
    } catch (error) {
      throw new Error(`${JSON.stringify(file)}: ${error.message}`, {
        cause: error,
      });
    }
  });

  return changesetFiles.length;
}

/**
 * Main function to check for changesets
 */
function checkChangesets() {
  console.log('Checking for pending changeset files...\n');

  const jsRootConfig = parseJsRootConfig();
  const jsRoot = getJsRoot({ jsRoot: jsRootConfig, verbose: true });
  const changesetDir = getChangesetDir({ jsRoot });
  const { name: packageName } = readPackageInfo({ jsRoot });

  console.log(`Package: ${packageName}`);
  console.log(`Changeset directory: ${changesetDir}`);

  const changesetCount = countChangesetFiles(changesetDir, packageName);

  console.log(`Found ${changesetCount} changeset file(s)`);

  setOutput('has_changesets', changesetCount > 0 ? 'true' : 'false');
  setOutput('changeset_count', String(changesetCount));
}

// Run the check
checkChangesets();
