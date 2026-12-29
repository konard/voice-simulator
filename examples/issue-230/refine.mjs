// Offline analysis by synthesis, given a time-aligned reference.
// Fit bounded magnitude gains to the residual after each overlap-add.
// Each pass starts from the previous physical render or filtered result.
// There is no phase input from the recording and a silent solver stays silent.
import { fitSpectrum, applySpectrum } from '../../src/session/copy-spectrum.js';

export function* refine(reference, simulation, rounds = 16) {
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 64) {
    throw new RangeError('Expected 1 to 64 rounds');
  }
  const { sampleRate } = simulation;
  let audio = simulation;
  for (let pass = 1; pass <= rounds; pass++) {
    const gains = fitSpectrum(reference, audio);
    audio = {
      samples: applySpectrum(audio.samples, sampleRate, gains),
      sampleRate,
    };
    yield { pass, audio };
  }
}
