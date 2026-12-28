/** Check the clock and visible syllable spans together. Unlicense. */
import assert from 'node:assert/strict';
import {
  highlightAt,
  ipaPieces,
  paintHighlight,
  spokenPieces,
  textPieces,
} from '../../examples/universal-app/src/components/highlight.js';
import { fakeRoot } from './highlight-root.js';

function current(root, frame) {
  paintHighlight(root, frame);
  return root.spans.filter((span) =>
    span.classList.contains('syllable-current')
  );
}

// A number like 3 has a single source range and a separate spoken row.
// The app renders its syllables in that row, e.g. "three".
export function checkHighlights(text, timeline) {
  const ipa = fakeRoot(ipaPieces(timeline));
  const letters = fakeRoot(textPieces(text, timeline));
  const spoken = fakeRoot(
    timeline.words.flatMap((entry, word) =>
      spokenPieces(entry).map((piece) => ({ ...piece, word }))
    )
  );
  let count = 0;
  for (const [word, entry] of timeline.words.entries()) {
    for (const [syllable, { start, end }] of entry.syllables.entries()) {
      const message = JSON.stringify({ text, word, syllable, start, end });
      assert.ok(end > start, message);
      count++;
      for (const time of [
        start,
        (start + end) / 2,
        Math.max(start, end - 0.001),
      ]) {
        assert.deepEqual(
          highlightAt(timeline, time),
          { word, syllable },
          message
        );
        const frame = { timeline, time, speaking: true };
        const phonetic = current(ipa, frame);
        const written = current(letters, frame);
        const reading = current(spoken, frame);
        assert.equal(phonetic.length, 1, message);
        assert.equal(Math.max(written.length, reading.length), 1, message);
        for (const { dataset: span } of [...phonetic, ...written, ...reading]) {
          assert.equal(Number(span.word), word, message);
          assert.ok(
            Number(span.syllable) <= syllable &&
              syllable <= Number(span.syllableLast ?? span.syllable),
            message
          );
        }
      }
    }
  }
  assert.ok(count > 0, text);
  return count;
}
