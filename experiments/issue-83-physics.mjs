/**
 * Controlled solver checks for #195. Pass a source tree to test a pinned
 * revision without changing the current checkout. Unlicense.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { synthesize } = await import(
  pathToFileURL(resolve(process.argv[2] ?? '.', 'src/synthesize.js')).href
);

function render(tier, ipa, options = {}) {
  const { samples } = synthesize(ipa, {
    tier,
    engine: 'js',
    source: 'folds',
    interaction: true,
    subglottal: true,
    seed: 1,
    headroom: 12,
    ipa: true,
    ...options,
  });
  assert.ok(samples.length && samples.every(Number.isFinite));
  return samples;
}

function energy(samples) {
  return samples.reduce((sum, x) => sum + x * x, 0);
}

const results = [];
function compare(tier, name, reference, variant) {
  const baseline = energy(reference);
  assert.ok(baseline > 0);
  const change = 10 * Math.log10(energy(variant) / baseline);
  results.push({ tier, name, dB: Number(change.toFixed(4)) });
  return change;
}

for (const tier of ['medium', 'high']) {
  const coupled = render(tier, 'ˈama');
  for (const [name, control] of [
    ['uncoupled', { interaction: false, subglottal: false }],
    ['no trachea', { subglottal: false }],
    ['double wall losses', { head: { wallLoss: 2 } }],
  ]) {
    const samples = render(tier, 'ˈama', control);
    assert.equal(coupled.length, samples.length);
    const change = compare(tier, name, coupled, samples);
    const delta = samples.map((x, i) => x - coupled[i]);
    const relative = Math.sqrt(energy(delta) / energy(coupled));
    results.at(-1).relativeRms = Number(relative.toFixed(5));
    assert.ok(relative > 0.001);
    if (control.head) {
      assert.ok(change < 0);
    }
  }
  const quieter = compare(
    tier,
    'half frication',
    render(tier, 'sː'),
    render(tier, 'sː', { head: { fricationLevel: 0.5 } })
  );
  assert.ok(quieter < 0);
  // Energy ignores the zero padding from the propagation delay.
  for (const ipa of ['ˈa', 'mː']) {
    const heard = (distance) =>
      render(tier, ipa, { output: 'microphone', microphone: { distance } });
    const drop = compare(tier, `${ipa} 10 to 20 cm`, heard(10), heard(20));
    assert.ok(Math.abs(drop + 20 * Math.log10(2)) < 1);
  }
}
console.log(JSON.stringify(results, null, 2));
