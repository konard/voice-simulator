import { readFileSync } from 'node:fs';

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
