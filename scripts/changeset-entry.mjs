import { parse } from 'yaml';

// PR validation, release detection and merging must agree on the bump.
// Discovery also encounters ordinary Markdown and other packages' entries.
export function parseChangesetEntry(
  content,
  packageName,
  { discovery = false } = {}
) {
  const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (discovery && !header && !/^---(?:\r?\n|$)/.test(content)) {
    return null;
  }
  let targets;
  try {
    targets =
      header &&
      parse(header[1], {
        uniqueKeys: true,
        mapAsMap: true,
        maxAliasCount: 0,
      });
  } catch {
    throw new Error('Invalid changeset YAML. Specify each package only once.');
  }
  if (discovery && targets instanceof Map && !targets.has(packageName)) {
    return null;
  }
  const type =
    targets instanceof Map && targets.size === 1 && targets.get(packageName);
  if (!['patch', 'minor', 'major'].includes(type)) {
    throw new Error(
      `Could not parse version type. Specify only '${packageName}' with major, minor, or patch in the changeset header.`
    );
  }
  const description = content.slice(header[0].length).trim();
  if (!description.replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim()) {
    throw new Error(
      'Changeset must include a non-empty description of the changes'
    );
  }
  return { type, description };
}
