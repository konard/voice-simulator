/** Keep phone durations from the simulator within the calibration domain. Unlicense. */
import assert from 'node:assert/strict';
import { it } from 'test-anywhere';
import {
  analyzeForDecode,
  decoderSettings,
  prepareIpaDecode,
} from '../src/recognition/decode-pipeline.js';
import {
  DECODER_VOICES,
  renderDecoderText,
} from './helpers/decoder-material.js';

it('falls back to templates when the entire utterance is far from simulator spectra', () => {
  const rate = 16000;
  const options = {
    voice: DECODER_VOICES.male,
    language: 'en',
    whisper: false,
  };
  const { samples } = renderDecoderText(
    'Hello world.',
    options.voice,
    rate,
    'en'
  );
  const settings = decoderSettings(rate, options);
  const analysis = analyzeForDecode(samples, rate, options, settings);
  const { frames } = analysis;
  const clean = prepareIpaDecode(analysis, settings).prepared;
  assert.ok(clean.path?.length);
  // Simulate a fixed color across the recording, leaving landmarks and
  // timing unchanged. Alternate log powers by about 6.5 dB per band.
  const mel = frames.mel.map((v, i) => v + (i % 2 ? 1.5 : -1.5));
  const colored = { ...analysis, frames: { ...frames, mel } };
  const { prepared } = prepareIpaDecode(colored, settings);
  assert.equal(prepared.path, undefined);
  const lpc = decoderSettings(rate, { ...options, renderedSeeds: false });
  assert.deepEqual(
    prepared.times,
    prepareIpaDecode(colored, lpc).prepared.times
  );
});
