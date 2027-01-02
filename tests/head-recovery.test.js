/** Verify shape round trips separately from speech-only estimates. Unlicense. */
import { describe, it, expect } from 'test-anywhere';
import {
  audioTierIndex,
  textToIpa,
  decodeWav,
  encodeWav,
  headModelObj,
  presetHeadConfig,
  randomHeadConfig,
  synthesize,
} from '../src/index.js';
import {
  embedWavHead,
  readWavHead,
  estimateHead,
} from '../src/analysis/head-recovery.js';
import { exportAudio } from '../examples/universal-app/src/engine/audio-export.js';

import { createWorkerHandler } from '../src/engine/worker-protocol.js';
import { recoverHead } from '../examples/universal-app/src/engine/recover-head.js';

const transcript = 'Hello there.';
const synthesis = { physics: 'continuous', tier: 'wideband', seed: 1 };
const generated = (head) => synthesize(transcript, { ...synthesis, head });

describe('recovering a simulator head', () => {
  it('reconstructs each California preset OBJ using only untagged PCM and a known render recipe', () => {
    for (const preset of [
      'californiaMale',
      'californiaFemale',
      'californiaBoy',
      'californiaGirl',
    ]) {
      const head = presetHeadConfig(preset);
      const { samples, sampleRate } = generated(head);
      const wav = encodeWav(samples, sampleRate);
      expect(readWavHead(wav)).toBe(null);
      const result = estimateHead(decodeWav(wav).samples, sampleRate, {
        transcript,
        synthesis,
      });
      expect(result.method).toBe('waveform');
      expect(result.preset).toBe(preset);
      expect(headModelObj(result.head) === headModelObj(head)).toBe(true);
    }
  });
  it('can guess a whole California preset from untagged speech without claiming a waveform match', () => {
    for (const preset of [
      'californiaMale',
      'californiaFemale',
      'californiaBoy',
      'californiaGirl',
    ]) {
      const head = presetHeadConfig(preset);
      const { samples, sampleRate } = generated(head);
      const wav = encodeWav(samples, sampleRate);
      const result = recoverHead(wav, {
        recipe: { transcript: '', presetOnly: true },
      });
      expect(result.method).toBe('template');
      expect(result.preset).toBe(preset);
      expect(headModelObj(result.head) === headModelObj(head)).toBe(true);
    }
    expect(() =>
      estimateHead(new Float32Array(8000), 8000, { presetOnly: true })
    ).toThrow();
  });
  it('distinguishes tagged skull widths even when untagged speech is identical', () => {
    const original = presetHeadConfig('californiaMale');
    const narrow = { ...original, headWidth: 0.93 };
    const options = { ...synthesis, engine: 'js' };
    const render = (head) => synthesize(transcript, { ...options, head });
    const { samples, sampleRate } = render(narrow);
    expect(samples).toEqual(render(original).samples);
    const wav = encodeWav(samples, sampleRate);
    const match = estimateHead(samples, sampleRate, {
      transcript,
      synthesis: options,
    });
    expect(match.method).toBe('waveform');
    expect(match.preset).toBe('californiaMale');
    expect(headModelObj(match.head) === headModelObj(narrow)).toBe(false);
    const restored = readWavHead(embedWavHead(wav, narrow));
    expect(headModelObj(restored) === headModelObj(narrow)).toBe(true);
  });
  it('labels assumed geometry and rejects silence or an empty search bank', () => {
    const { samples, sampleRate } = generated(
      presetHeadConfig('californiaMale')
    );
    samples[0] = 0.5;
    const result = estimateHead(samples, sampleRate, {
      transcript,
      synthesis,
      presets: ['californiaMale'],
    });
    expect(result.method).toBe('estimate');
    expect(result.assumed.includes('headWidth')).toBe(true);
    expect(result.assumed.includes('pitch')).toBe(false);
    expect(result.assumed.includes('vocalTractLength')).toBe(false);
    expect(Math.abs(result.head.pitch - 124) < 30).toBe(true);
    expect(() => estimateHead(samples, sampleRate, { presets: [] })).toThrow();
    expect(() =>
      estimateHead(new Float32Array(sampleRate), sampleRate)
    ).toThrow();
  });
  it('opts in to reusable settings without saving extra fields or changing samples', async () => {
    const head = randomHeadConfig(232);
    const { samples, sampleRate } = generated(head);
    for (const id of ['wav-16', 'wav-24', 'wav-32f']) {
      const getFile = async (settings) =>
        new Uint8Array(
          await exportAudio(
            samples.subarray(0, 1001),
            sampleRate,
            id,
            undefined,
            settings
          ).blob.arrayBuffer()
        );
      const plain = await getFile();
      const tagged = await getFile({ ...head, transcript: 'SECRET' });
      expect(readWavHead(plain)).toBe(null);
      expect(
        new globalThis.TextDecoder().decode(tagged).includes('SECRET')
      ).toBe(false);
      const restored = readWavHead(tagged);
      expect(restored).toEqual(head);
      expect(headModelObj(restored) === headModelObj(head)).toBe(true);
      expect(decodeWav(tagged).samples).toEqual(decodeWav(plain).samples);
    }
  });
  it('fails closed for duplicate, truncated, oversized or modified records', () => {
    const wav = encodeWav([0, 0.5, -0.5], 16000);
    const tagged = embedWavHead(wav, { pitch: 175 });
    expect(() => embedWavHead(tagged, {})).toThrow();
    expect(() => readWavHead(tagged.subarray(0, -1))).toThrow();
    const oversized = tagged.slice();
    new DataView(oversized.buffer).setUint32(wav.length + 4, 0xffffffff, true);
    expect(() => readWavHead(oversized)).toThrow();
    for (const offset of [44, wav.length + 20]) {
      const changed = tagged.slice();
      changed[offset] ^= 1;
      expect(() => readWavHead(changed)).toThrow();
    }
  });
});

it('matches a seeded preset from an untagged app worker download', async () => {
  const preset = 'californiaBoy';
  const seed = '232';
  const head = randomHeadConfig(seed, { preset });
  const { ipa, lang } = textToIpa(transcript, { lang: 'en', accent: 'en-US' });
  const tier = 'wideband';
  let samples, sampleRate;
  const handle = createWorkerHandler((event) => {
    if (event.type === 'start') {
      sampleRate = event.sampleRate;
      samples = new Float32Array(event.totalSamples);
    } else if (event.type === 'chunk') {
      samples.set(event.samples, event.start);
    }
  });
  await handle({
    type: 'speak',
    id: 1,
    ipa,
    lang,
    head,
    seed,
    engine: 'js',
    tier: audioTierIndex(tier),
    physics: 'continuous',
  });
  const file = exportAudio(samples, sampleRate);
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  const recipe = { transcript, tier, seed };
  const result = recoverHead(bytes, { recipe });
  expect(result.method).toBe('waveform');
  expect(result.head).toEqual(head);
  // Compare every app format at its source precision. Re-quantizing PCM24
  // to PCM16 can round twice. Tiny float edits must also remain visible.
  for (const [id, format] of [
    ['wav-24', { bitDepth: 24 }],
    ['wav-32f', { bitDepth: 32, float: true }],
  ]) {
    const download = exportAudio(samples, sampleRate, id);
    const wav = new Uint8Array(await download.blob.arrayBuffer());
    const match = recoverHead(wav, { recipe });
    expect(match.method).toBe('waveform');
    expect(match.head).toEqual(head);
    const altered = decodeWav(wav).samples;
    altered[0] += 1 / 8388608;
    expect(
      recoverHead(encodeWav(altered, sampleRate, format), { recipe }).method
    ).toBe('estimate');
  }
  const guess = recoverHead(bytes, {
    recipe: { ...recipe, transcript: '', presetOnly: true },
  });
  expect(guess.method).toBe('template');
  expect(guess.head).toEqual(head);
  const saved = embedWavHead(bytes, { pitch: 100 });
  expect(recoverHead(saved, { recipe }).method).toBe('settings');
  expect(
    recoverHead(saved, {
      recipe: { ...recipe, transcript: '' },
      ignoreSettings: true,
    }).method
  ).toBe('estimate');
});

it('recovers the same OBJ across a pause and checks the last phrase too', () => {
  const recipe = {
    transcript: 'One, two.',
    seed: '232',
    tier: 'telephone',
    lang: 'en',
    physics: 'classic',
    allPresets: true,
  };
  const head = randomHeadConfig(recipe.seed, { preset: 'animeSpark' });
  const { ipa } = textToIpa(recipe.transcript, { lang: 'en', accent: 'en-US' });
  const parts = ipa.split(/(?<=,) /u);
  expect(parts.length).toBe(2);
  const pcm = parts.map(
    (part) =>
      synthesize(part, { ...recipe, head, ipa: true, engine: 'js' }).samples
  );
  const joined = new Float32Array(pcm[0].length + pcm[1].length);
  joined.set(pcm[0]);
  joined.set(pcm[1], pcm[0].length);
  const result = recoverHead(encodeWav(joined, 8000), { recipe });
  expect(result.method).toBe('waveform');
  expect(result.preset).toBe('animeSpark');
  expect(headModelObj(result.head) === headModelObj(head)).toBe(true);
  joined[joined.length - 1] = 0.5;
  const changed = recoverHead(encodeWav(joined, 8000), { recipe });
  expect(changed.method).toBe('estimate');
});
