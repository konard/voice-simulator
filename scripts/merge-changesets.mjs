#!/usr/bin/env bun

/**
 * Merge multiple changeset files into a single changeset
 *
 * Key behavior:
 * - Combines all pending changesets into a single changeset file
 * - Uses the highest version bump type (major > minor > patch)
 * - Preserves all descriptions in stable filename order
 * - Removes the individual changeset files after merging
 * - Does nothing if there's only one or no changesets
 * - Fails if any changeset cannot be parsed
 *
 * This script is run before `changeset version` to ensure a clean release
 * even when multiple PRs have merged before a release cycle.
 */

import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs';
import { join } from 'path';

import { parseChangesetEntry } from './changeset-entry.mjs';
import { getChangesetDir, getJsRoot, parseJsRootConfig } from './js-paths.mjs';
import { formatChangesetHeader, readPackageInfo } from './package-info.mjs';
import { printUntrusted } from './github-actions-log.mjs';

// Version bump type priority (higher number = higher priority)
const BUMP_PRIORITY = {
  patch: 1,
  minor: 2,
  major: 3,
};

/**
 * Generate a random changeset file name (similar to what @changesets/cli does)
 * @returns {string}
 */
function generateChangesetName() {
  const adjectives = [
    'bright',
    'calm',
    'cool',
    'cyan',
    'dark',
    'fast',
    'gold',
    'good',
    'green',
    'happy',
    'kind',
    'loud',
    'neat',
    'nice',
    'pink',
    'proud',
    'quick',
    'red',
    'rich',
    'safe',
    'shy',
    'soft',
    'sweet',
    'tall',
    'warm',
    'wise',
    'young',
  ];
  const nouns = [
    'apple',
    'bird',
    'book',
    'car',
    'cat',
    'cloud',
    'desk',
    'dog',
    'door',
    'fish',
    'flower',
    'frog',
    'grass',
    'house',
    'key',
    'lake',
    'leaf',
    'moon',
    'mouse',
    'owl',
    'park',
    'rain',
    'river',
    'rock',
    'sea',
    'star',
    'sun',
    'tree',
    'wave',
    'wind',
  ];

  const randomAdjective =
    adjectives[Math.floor(Math.random() * adjectives.length)];
  const randomNoun = nouns[Math.floor(Math.random() * nouns.length)];

  return `${randomAdjective}-${randomNoun}`;
}

/**
 * Get the highest priority bump type
 * @param {string[]} types
 * @returns {string}
 */
function getHighestBumpType(types) {
  let highest = 'patch';
  for (const type of types) {
    if (BUMP_PRIORITY[type] > BUMP_PRIORITY[highest]) {
      highest = type;
    }
  }
  return highest;
}

/**
 * Create a merged changeset file
 * @param {string} type
 * @param {string[]} descriptions
 * @param {string} packageName
 * @returns {string}
 */
function createMergedChangeset(type, descriptions, packageName) {
  const combinedDescription = descriptions.join('\n\n');

  return `---
${formatChangesetHeader(packageName, type)}
---

${combinedDescription}
`;
}

function main() {
  console.log('Checking for multiple changesets to merge...');
  const jsRootConfig = parseJsRootConfig();
  const jsRoot = getJsRoot({ jsRoot: jsRootConfig, verbose: true });
  const changesetDir = getChangesetDir({ jsRoot });
  const { name: packageName } = readPackageInfo({ jsRoot });
  console.log(`Package: ${packageName}`);

  // Get all changeset files
  const changesetFiles = readdirSync(changesetDir).filter(
    (file) => file.endsWith('.md') && file !== 'README.md'
  );

  console.log(`Found ${changesetFiles.length} changeset file(s)`);

  // If 0 or 1 changesets, nothing to merge
  if (changesetFiles.length <= 1) {
    console.log('No merging needed (0 or 1 changeset found)');
    return;
  }

  console.log('Multiple changesets found, merging...');
  changesetFiles.forEach((file) => console.log(`  - ${file}`));

  // Git does not preserve mtimes. Repeated checkouts need the same notes.
  const parsedChangesets = changesetFiles.sort().map((file) => {
    const filePath = join(changesetDir, file);
    const content = readFileSync(filePath, 'utf8');
    try {
      return { file, filePath, ...parseChangesetEntry(content, packageName) };
    } catch (error) {
      throw new Error(`${JSON.stringify(file)}: ${error.message}`, {
        cause: error,
      });
    }
  });

  // Determine the highest bump type
  const bumpTypes = parsedChangesets.map((c) => c.type);
  const highestBumpType = getHighestBumpType(bumpTypes);

  console.log(`\nMerge summary:`);
  console.log(`  Bump types found: ${[...new Set(bumpTypes)].join(', ')}`);
  console.log(`  Using highest: ${highestBumpType}`);

  const descriptions = parsedChangesets.map((c) => c.description);

  console.log(`  Descriptions to merge: ${descriptions.length}`);

  // Create merged changeset content
  const mergedContent = createMergedChangeset(
    highestBumpType,
    descriptions,
    packageName
  );

  // Generate a unique name for the merged changeset
  const mergedFileName = `merged-${generateChangesetName()}.md`;
  const mergedFilePath = join(changesetDir, mergedFileName);

  // Write the merged changeset
  writeFileSync(mergedFilePath, mergedContent, { flag: 'wx' });
  console.log(`\nCreated merged changeset: ${mergedFileName}`);

  // Remove the original changeset files
  console.log('\nRemoving original changeset files:');
  for (const changeset of parsedChangesets) {
    unlinkSync(changeset.filePath);
    console.log(`  Removed: ${changeset.file}`);
  }

  console.log('\nChangeset merge completed successfully');
  console.log('\nMerged changeset content:');
  printUntrusted(mergedContent);
}

try {
  main();
} catch (error) {
  console.error(`::error::${error.message}`);
  if (process.env.DEBUG) {
    console.error('Stack trace:', error.stack);
  }
  process.exitCode = 1;
}
