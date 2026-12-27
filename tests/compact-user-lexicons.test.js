import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'test-anywhere';
import { runCli } from '../bin/voice-simulator.js';
import { clearLexicons, ipaToText, synthesize } from '../src/index.js';
import { VoiceEngine } from '../examples/universal-app/src/engine/voice-engine.js';
import {
  getLexicons,
  loadLexiconFile,
  removeLexicon,
  subscribeLexicons,
} from '../examples/universal-app/src/engine/user-lexicons.js';

const custom = { xalabra: 'kaˈlabɾa' };
const input = 'Hola xalabra';
const ipa = 'ˈola kaˈlabɾa';
const file = (data) => new globalThis.Blob([JSON.stringify(data)]);

it('applies session JSON to speech, retaining valid entries across failed replacements', async () => {
  const engine = new VoiceEngine({
    createWorker: () => ({ addEventListener() {}, postMessage() {} }),
    loadLexicon: async () => null,
  });
  const request = {
    text: input,
    lang: 'es',
    head: {},
    seed: 1,
    mode: 'visual',
  };
  let updates = 0;
  const unsubscribe = subscribeLexicons(() => updates++);
  try {
    await loadLexiconFile('es', file(custom));
    for (const bad of [
      {},
      [],
      { chat: '?' },
      { chat: 'ʃa', Chat: 'ʃat' },
      { x: 'a'.repeat(65) },
      { 'two words': 'a' },
      'x'.repeat(65536),
    ]) {
      await assert.rejects(loadLexiconFile('es', file(bad)));
    }
    assert.equal(updates, 1);
    assert.deepEqual(getLexicons(), { es: custom });
    await engine.speak(request);
    assert.equal(engine.status.ipa, ipa);
    removeLexicon('es');
    assert.equal(updates, 2);
    await engine.speak(request);
    assert.notEqual(engine.status.ipa, ipa);
  } finally {
    unsubscribe();
    removeLexicon('es');
  }
});

it('sends a local spelling through a worker session and clears it for the next one', async () => {
  const messages = [];
  let handle;
  const { addEventListener, postMessage } = globalThis;
  globalThis.addEventListener = (type, callback) => {
    if (type === 'message') {
      handle = (data) => callback({ data });
    }
  };
  globalThis.postMessage = (message) => messages.push(message);
  try {
    // A worker registers its listener on module evaluation. Bun can run
    // the recognition settings suite in this realm too. Give this mock
    // a distinct worker instance, including its own message queue.
    await import('../examples/universal-app/src/engine/recognition-worker.js?dictionary');
    const { samples, sampleRate } = synthesize(input, {
      lang: 'es',
      lexicon: { es: custom },
      tier: 'telephone',
      seed: 1,
      engine: 'js',
    });
    const start = {
      type: 'start',
      sampleRate,
      sampleCount: samples.length,
      languages: ['es'],
      modes: false,
    };
    await handle({ ...start, id: 1, dictionary: custom });
    await handle({ type: 'chunk', samples, id: 1 });
    await handle({ type: 'stop', id: 1 });
    const result = messages.at(-1);
    assert.equal(result.type, 'result', result.message);
    assert.deepEqual(
      result.result.words.map(({ text }) => text),
      ['hola', 'xalabra']
    );
    await handle({ ...start, id: 2 });
    assert.notEqual(ipaToText(ipa, { language: 'es' }).text, 'hola xalabra');
    await handle({ type: 'reset', id: 2 });
  } finally {
    Object.assign(globalThis, { addEventListener, postMessage });
    clearLexicons();
  }
});

it('uses --lexicon for Spanish CLI synthesis and recognition in separate loads', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-lexicon-'));
  const path = join(dir, 'words.json');
  const wav = join(dir, 'speech.wav');
  const flags = ['--lang', 'es', '--lexicon', path, '--engine', 'js'];
  try {
    writeFileSync(path, JSON.stringify(custom));
    const lines = [];
    const io = {
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    };
    assert.equal(
      await runCli(
        [
          'say',
          input,
          '--seed',
          '1',
          '--tier',
          'telephone',
          '-o',
          wav,
          ...flags,
        ],
        io
      ),
      0
    );
    clearLexicons();
    assert.equal(
      await runCli(
        ['recognize', wav, '--threads', '1', '--json', ...flags],
        io
      ),
      0
    );
    assert.deepEqual(
      JSON.parse(lines.at(-1)).words.map(({ text }) => text),
      ['hola', 'xalabra']
    );
  } finally {
    clearLexicons();
    rmSync(dir, { recursive: true, force: true });
  }
});
