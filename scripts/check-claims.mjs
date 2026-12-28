#!/usr/bin/env node
/** Require evidence or goal wording in public descriptions. Unlicense. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const files = [
  'README.md',
  'docs/VISION.md',
  'package.json',
  'examples/universal-app/src/i18n.js',
];
const claim =
  /\b(?:state(?:\s+|-)of(?:\s+|-)the(?:\s+|-)art|indistinguishable|human-like)\b/iu;
const support =
  /\bgoal\b|\]\((?:\/|(?:\.\.?\/)*)(?:docs\/)?reports\/state-of-the-art\.md(?:#[^\s)]*)?\)|https:\/\/github\.com\/konard\/voice-simulator\/blob\/[^\s)]+\/docs\/reports\/state-of-the-art\.md(?:#[^\s)>]*)?(?=[)>]|[.,!?]?(?:\s|$))/iu;

function paragraphs(text) {
  return text
    .split(/\r?\n(?:[ \t]*\r?\n)+/u)
    .flatMap((block) =>
      block.split(/\r?\n(?=\||#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s)/u)
    );
}

function stringValues(value) {
  return typeof value === 'string'
    ? paragraphs(value)
    : Object.values(value).flatMap(stringValues);
}

async function content(file) {
  if (file.endsWith('package.json')) {
    return paragraphs(JSON.parse(readFileSync(file, 'utf8')).description ?? '');
  }
  if (file.endsWith('/i18n.js') || file === 'i18n.js') {
    const { strings } = await import(pathToFileURL(resolve(file)).href);
    return ['en', 'ru'].flatMap((locale) => stringValues(strings(locale)));
  }
  return paragraphs(readFileSync(file, 'utf8'));
}

export async function main(paths = process.argv.slice(2)) {
  let unsupported = false;
  for (const file of paths.length ? paths : files) {
    for (const paragraph of await content(file)) {
      if (claim.test(paragraph) && !support.test(paragraph)) {
        console.error(
          `${file}: unsupported claim: ${paragraph.trim().replace(/\s+/gu, ' ')}`
        );
        unsupported = true;
      }
    }
  }
  return Number(unsupported);
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  process.exitCode = await main();
}
