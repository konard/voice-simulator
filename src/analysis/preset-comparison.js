/** Compare known simulator presets without the words of the recording. Unlicense. */
import { resample } from '../audio/resample.js';
import { cepstra, powerFrames } from '../metrics/spectrum.js';
import { analyzePitchFrames, workingRate } from '../recognition/frontend.js';
import { trackPitchFrames } from '../recognition/pitch.js';
import { synthesize } from '../synthesize.js';
import { sliceVoiceSamples } from './voice-features.js';
import { NoVoicedSpeechError } from './voice-fit-statistics.js';

const TIERS = { 8000: 'telephone', 11025: 'narrowband', 16000: 'wideband' };

// A short voiced probe with several vowel heights, lip shapes and accents.
// No reference waveform, words or fitted statistics from a test recording.
const PROBE = 'mi ˈne la ˈso ru.';

function features(samples, rate) {
  const frames = analyzePitchFrames(samples, rate, { hop: 0.005 });
  const voiced = trackPitchFrames(frames)
    .f0.filter((hz) => hz > 0)
    .sort();
  if (voiced.length < 20) {
    throw new NoVoicedSpeechError();
  }
  // Short phrases spend very different fractions of time in the final
  // fall. Compare the upper decile of both tracks, avoiding isolated peaks.
  const pitch = voiced[Math.floor(0.9 * voiced.length)];
  const power = powerFrames(samples, rate, { hop: 0.015 });
  const energy = power.map((p) => p.reduce((a, b) => a + b, 0));
  const floor = Math.max(...energy) * 0.01;
  const rows = cepstra(power, rate).filter((_, i) => energy[i] > floor);
  if (!rows.length) {
    throw new NoVoicedSpeechError();
  }
  return { pitch, rows };
}

// The vowel sequence of the input is unknown. Each energetic input frame
// chooses its own nearest probe frame. Skip c0 so gain is immaterial.
function score(target, probe) {
  let total = 0;
  for (const row of target.rows) {
    let nearest = Infinity;
    for (const other of probe.rows) {
      let squared = 0;
      for (let i = 1; i < row.length; i++) {
        squared += (row[i] - other[i]) ** 2;
      }
      nearest = Math.min(nearest, squared);
    }
    total += Math.sqrt(nearest);
  }
  const semitones = 12 * Math.log2(target.pitch / probe.pitch);
  return total / target.rows.length + semitones ** 2;
}

export function presetScorer(samples, sampleRate, physics = 'continuous') {
  const rate = workingRate(sampleRate);
  const input = sliceVoiceSamples(samples, Math.floor(10 * sampleRate));
  const target = features(resample(input, sampleRate, rate), rate);
  return (head) => {
    const probe = synthesize(PROBE, {
      head,
      physics,
      lang: 'en',
      ipa: true,
      engine: 'js',
      seed: 1,
      tier: TIERS[rate],
    });
    try {
      return score(target, features(probe.samples, rate));
    } catch (error) {
      if (error instanceof NoVoicedSpeechError) {
        return Infinity;
      }
      throw error;
    }
  };
}
