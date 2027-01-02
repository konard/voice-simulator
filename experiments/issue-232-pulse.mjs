// Measure the source itself over one normalized period, without tract filtering.
// Midpoint quadrature resolves even the fastest return in the supported Rd range.
import { lfParameters, lfWaveform } from '../src/acoustics/glottis.js';

const count = 65536;
for (const tenseness of [0.9, 0.8, 0.6, 0.4, 0.2, 0.1]) {
  const pulse = lfParameters(tenseness);
  let mean = 0;
  let real1 = 0;
  let imag1 = 0;
  let real2 = 0;
  let imag2 = 0;
  for (let n = 0; n < count; n++) {
    const t = (n + 0.5) / count;
    const sample = lfWaveform(pulse, t);
    const phase = 2 * Math.PI * t;
    mean += sample;
    real1 += sample * Math.cos(phase);
    imag1 -= sample * Math.sin(phase);
    real2 += sample * Math.cos(2 * phase);
    imag2 -= sample * Math.sin(2 * phase);
  }
  console.log({
    tenseness,
    mean: mean / count,
    slopeRatio: (pulse.ta * pulse.epsilon) / pulse.delta,
    h1MinusH2Db:
      20 * Math.log10(Math.hypot(real1, imag1) / Math.hypot(real2, imag2)),
  });
}
