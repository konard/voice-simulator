/**
 * Pinned SOVA RuDevices test shard. Its 333 MB row group exceeds the
 * dataset viewer's 300 MB scan limit. The first twenty rows use the
 * first twenty dictionary entries in both columns, in order. Read only
 * the prefixes we need. Do not apply these offsets to any other shard.
 * Unlicense.
 */
import { Buffer } from 'node:buffer';

const SHARD =
  'https://huggingface.co/datasets/bond005/sova_rudevices/resolve/d9197eacfb0afff29d90a2d4e7d0d98a5dfb54bc/data/test-00000-of-00002-e3baf0fee2116c5f.parquet';

// Snappy literals and overlapping back references. The uncompressed size
// advertised by the dictionary covers many more recordings than we use.
// Stop after the requested prefix, even for a command spanning its end.
export function snappyPrefix(input, length) {
  const output = Buffer.alloc(length);
  let at = 0;
  while (input.readUInt8(at++) & 128) {
    // Skip the variable-length size.
  }
  let written = 0;
  while (written < length) {
    const tag = input.readUInt8(at++);
    const kind = tag & 3;
    let size = 1 + (tag >>> 2);
    if (kind === 0) {
      if (size > 60) {
        const bytes = size - 60;
        size = input.readUIntLE(at, bytes) + 1;
        at += bytes;
      }
      const copy = Math.min(size, length - written);
      if (at + copy > input.length) {
        throw new Error('Truncated dictionary literal');
      }
      input.copy(output, written, at, at + copy);
      written += copy;
      at += copy;
    } else {
      const bytes = 1 << (kind - 1);
      let distance = input.readUIntLE(at, bytes);
      at += bytes;
      if (kind === 1) {
        distance += (tag & 224) << 3;
        size = 4 + ((tag >>> 2) & 7);
      }
      if (distance === 0 || distance > written) {
        throw new Error('Invalid dictionary copy distance');
      }
      for (let i = 0; i < size && written < length; i++) {
        output[written] = output[written - distance];
        written++;
      }
    }
  }
  return output;
}

export function dictionaryEntries(bytes, count) {
  const entries = [];
  let offset = 0;
  while (entries.length < count) {
    const size = bytes.readUInt32LE(offset);
    offset += 4;
    if (size > bytes.length - offset) {
      throw new Error('Truncated dictionary entry');
    }
    entries.push(bytes.subarray(offset, offset + size));
    offset += size;
  }
  return entries;
}

// In this revision the Snappy blocks begin 19 and 25 bytes into the
// respective ranges. The reported WAV total excludes 20 length fields.
const TEXT = {
  offset: 327219066,
  size: 2048,
  skip: 19,
  bytes: 1441,
  sha256: '5107909c9188b9f3210b889f0cf9b9798c67ea1499334d4af75c9e5d5e233cef',
};
const WAV = {
  offset: 0,
  size: 2228224,
  skip: 25,
  bytes: 2145104,
  sha256: '358fa3593576a2ab69bdcd59bbd5c3063e26fd660c96dd410c922b69b976bac6',
};

export function isSovaTest(source) {
  return (
    source.dataset === 'bond005/sova_rudevices' &&
    source.split === 'test' &&
    source.config === 'default' &&
    source.textColumn === 'transcription' &&
    (source.audioColumn ?? 'audio') === 'audio' &&
    source.length === 20
  );
}

export const sovaRanges = [TEXT, WAV].map(shardUrl);

function shardUrl({ offset, size }) {
  return `${SHARD}?download=true&range=${offset}-${offset + size - 1}`;
}

export async function sovaPage(readRange) {
  async function column(range) {
    const data = await readRange(shardUrl(range), range);
    return dictionaryEntries(
      snappyPrefix(data.subarray(range.skip), range.bytes + 4 * 20),
      20
    );
  }
  const texts = await column(TEXT);
  const waves = await column(WAV);
  return {
    rows: texts.map((text, index) => ({
      row_idx: index,
      row: {
        transcription: text.toString(),
        audio: [{ src: `${SHARD}#${index}` }],
      },
    })),
    // Route the WAVs through the normal per-file cache and checksum
    // checks. The range downloader has already charged the byte budget.
    audioOptions: (index) => ({
      fetcher: () => new globalThis.Response(waves[index]),
      maxBytes: waves[index].length,
    }),
  };
}
