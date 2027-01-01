import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { glob, hasMagic, unescape } from 'glob';

const syntax = { nobrace: true, noext: true };

/** Keep the literal prefix separate so glob characters in the working
 * directory never become patterns. A Windows volume or UNC share is a root. */
export function splitPattern(line, cwd, paths = path) {
  const windows = paths.sep === '\\';
  const normalized = windows ? line.replaceAll('/', '\\') : line;
  const volume = paths.parse(normalized).root;
  const parts = normalized
    .slice(volume.length)
    .split(paths.sep)
    .filter(Boolean);
  if (!volume && parts[0] === '.') {
    parts.shift();
  }
  if (parts.includes('.') || parts.includes('..')) {
    throw new Error(`Invalid relative artifact pattern: ${line}`);
  }
  const options = { ...syntax, windowsPathsNoEscape: windows };
  const prefix = [];
  while (parts.length && !hasMagic(parts[0], options)) {
    prefix.push(unescape(parts.shift(), options));
  }
  const root = paths.resolve(cwd, volume + prefix.join(paths.sep));
  return {
    root,
    pattern: parts.join('/'),
    directory: normalized.endsWith(paths.sep),
  };
}

/** Only descend through directory links whose target is outside the current
 * chain. Other aliases of the same target must retain their own paths. */
function childrenIgnored(entry) {
  if (entry.name.startsWith('.')) {
    return true;
  }
  if (!entry.isSymbolicLink()) {
    return false;
  }
  const target = entry.realpathSync();
  if (!target) {
    return true;
  }
  for (let dir = entry.parent; dir; dir = dir.parent) {
    if (dir.realpathSync() === target) {
      return true;
    }
  }
  return false;
}

async function existing(file) {
  try {
    return await stat(file);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) {
      return null;
    }
    throw error;
  }
}

async function expand({ root, pattern, directory }) {
  if (path.basename(root).startsWith('.')) {
    return [];
  }
  const info = await existing(root);
  if (!info) {
    return [];
  }
  if (!info.isDirectory()) {
    return !pattern && !directory && info.isFile() ? [root] : [];
  }
  const patterns = pattern ? [`${pattern}/**`] : ['**'];
  if (pattern && !directory) {
    patterns.push(pattern);
  }
  const matches = await glob(patterns, {
    ...syntax,
    cwd: root,
    absolute: true,
    nodir: true,
    follow: true,
    dot: false,
    nocase: process.platform === 'win32',
    ignore: { childrenIgnored, ignored: (entry) => entry.name.startsWith('.') },
  });
  // glob can return dangling symlinks even with nodir and follow.
  const files = [];
  for (const match of matches) {
    if ((await existing(match))?.isFile()) {
      files.push(match);
    }
  }
  return files;
}

/** Newline-separated includes and exclusions are applied in input order.
 * Only includes participate in the common root used by the artifact SDK. */
export function artifactSearch(input, cwd = process.cwd()) {
  const rules = [];
  for (const raw of input.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const bangs = line.match(/^!*/u)[0].length;
    const pattern = line.slice(bangs).trim();
    if (!pattern) {
      throw new Error('Empty artifact pattern');
    }
    const home =
      pattern === '~' ||
      pattern.startsWith('~/') ||
      (path.sep === '\\' && pattern.startsWith('~\\'));
    const rule = home
      ? splitPattern(`.${pattern.slice(1)}`, homedir())
      : splitPattern(pattern, cwd);
    rules.push({ ...rule, exclude: bangs % 2 === 1 });
  }
  return {
    getSearchPaths: () =>
      rules.filter((rule) => !rule.exclude).map((rule) => rule.root),
    async glob() {
      const selected = new Map();
      for (const rule of rules) {
        for (const file of await expand(rule)) {
          const key = process.platform === 'win32' ? file.toLowerCase() : file;
          if (rule.exclude) {
            selected.delete(key);
          } else {
            selected.set(key, file);
          }
        }
      }
      return [...selected.values()].sort();
    },
  };
}
