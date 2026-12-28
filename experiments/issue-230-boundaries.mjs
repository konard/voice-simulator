import { readFileSync } from 'node:fs';

// Keep the ten-passage listening studies, eleven guided fits and three
// later transfer tests separate when extending the listening catalogue.
export const transferIds = ['LJ001-0101', 'LJ001-0102', 'LJ001-0103'];
export const originalReader = (id) =>
  id.startsWith('LJ') && id !== 'LJ001-0009' && !transferIds.includes(id);

export function narratorPassages(transfer) {
  return Object.entries(boundaries()).filter(
    ([id]) => id.startsWith('LJ') && transferIds.includes(id) === transfer
  );
}

export function boundaries() {
  const clips = {};
  let lines;
  for (const line of readFileSync(
    'examples/issue-230/boundaries.txt',
    'utf8'
  ).split('\n')) {
    if (!line || line.startsWith('#')) {
      continue;
    }
    if (line.startsWith('[')) {
      lines = [];
      clips[line.slice(1, -1)] = lines;
      continue;
    }
    const cells = line.split(' ');
    const words = [];
    for (let j = 1; j < cells.length; j += 2) {
      const start = +cells[j - 1] * 10;
      const end = +cells[j + 1] * 10;
      if (!(end > start && start >= (lines.at(-1)?.at(-1)?.end ?? 0))) {
        throw new Error(line);
      }
      words.push({ start, end, text: cells[j] });
    }
    lines.push(words);
  }
  return clips;
}
