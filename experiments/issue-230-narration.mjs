// Reproduce two text-only readers. See examples/issue-230/text-reader.md
// for the transfer archive. --render-only stops before opening any WAV.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readArticulated } from '../examples/issue-230/articulation.mjs';
import { loadVoice } from '../src/voice-file.js';
import { decodeWav, encodeWav } from '../src/audio/wav.js';
import { compareRecordings } from '../src/metrics/compare.js';
import { dynamics, relativeError } from './issue-230-levels.mjs';

const data = 'dev/log/issues/230/pulls/231/data';
const out = 'experiments/out/230/narration';
const transfer = `${out}/transfer`;
const trace = process.argv.includes('--trace');
const read = (name) => JSON.parse(readFileSync(name));
const sha256 = (wav) => createHash('sha256').update(wav).digest('hex');
const { head } = loadVoice(read('examples/issue-230/reader.json'));
const envelopes = read('examples/issue-230/envelopes.json');
const groups = {
  development: [
    ...read(`${data}/bookbot-held.json`),
    ...read(`${data}/bookbot-fresh.json`),
  ].map((row) => ({
    ...row,
    text: row.text
      .replace(/,$/, '.')
      .replace('"forty-two line Bible"', 'forty two line Bible')
      .replace('1455', 'fourteen fifty five'),
  })),
  transfer: read(`${transfer}/bookbot-transfer.json`),
};
const variants = ['articulated', 'narrated'];
mkdirSync(out, { recursive: true });
for (const { id, text } of Object.values(groups).flat()) {
  assert.match(id, /^LJ001-[0-9]{4}$/);
  for (const label of variants) {
    const draft = readArticulated(text, head, envelopes, {
      narration: label === 'narrated',
    });
    const wav = encodeWav(draft.samples, draft.sampleRate);
    writeFileSync(`${out}/${id}-${label}.wav`, wav);
    console.log(JSON.stringify({ id, label, sha256: sha256(wav) }));
  }
}
if (!process.argv.includes('--render-only')) {
  for (const [name, rows] of Object.entries(groups)) {
    score(name, rows);
  }
}

function score(group, rows) {
  const summary = { articulated: [], narrated: [] };
  for (const row of rows) {
    const { id } = row;
    const archive =
      group === 'development' || id === 'LJ001-0101' ? data : transfer;
    const bytes = readFileSync(`${archive}/${id}.wav`);
    assert.equal(sha256(bytes), row.sha256, id);
    const ref = decodeWav(bytes);
    if (trace) {
      console.error(id, 'reference · seconds, Hz, dBFS');
    }
    const target = dynamics(ref, trace);
    console.log(JSON.stringify({ id, label: 'reference', ...target }));
    for (const label of variants) {
      const file = `${id}-${label}.wav`;
      const wav = readFileSync(`${out}/${file}`);
      if (
        group === 'transfer' ||
        label === 'articulated' ||
        id === 'LJ001-0009'
      ) {
        assert.ok(wav.equals(readFileSync(`${archive}/${file}`)), file);
      }
      const test = decodeWav(wav);
      const { lsd, mcd, f0, timing } = compareRecordings(ref, test, {
        formants: false,
      });
      if (trace) {
        console.error(id, label, '· seconds, Hz, dBFS');
      }
      const stats = dynamics(test, trace);
      const metrics = {
        lsd,
        mcd,
        f0: f0.rmseCents,
        vde: f0.vde,
        correlation: f0.correlation,
        timing: timing.rmsSeconds,
        error: relativeError(ref, test),
        motionError: Math.abs(stats.speed - target.speed),
        balanceError: Math.abs(stats.h1h2 - target.h1h2),
      };
      assert.ok(Object.values(metrics).every(Number.isFinite));
      summary[label].push(metrics);
      console.log(JSON.stringify({ id, label, ...metrics, ...stats }));
    }
  }
  for (const [label, metrics] of Object.entries(summary)) {
    const means = {};
    for (const key of Object.keys(metrics[0])) {
      means[key] = metrics.reduce((sum, x) => sum + x[key], 0) / metrics.length;
    }
    console.log(JSON.stringify({ group, label, ...means }));
  }
}
