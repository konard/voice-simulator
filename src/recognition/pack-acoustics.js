/**
 * Small Gaussian supplement for compact packs. Keep the main model's
 * state IDs and context tables intact, including on mixed searches.
 * Unlicense.
 */
import { unpackHmmModel } from './hmm-model.js';
import { PACK_ACOUSTICS } from './data/pack-acoustics.js';

const cached = new WeakMap();

function join(a, b) {
  const out = new Float64Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

export function packAcoustics(base) {
  if (!cached.has(base)) {
    const supplement = unpackHmmModel({
      ...PACK_ACOUSTICS,
      lda: { dims: base.dims, rows: '', mean: '' },
    });
    // Preserve the original short nasal vowel approximation. The
    // long-vowel states below describe a different duration class.
    const ciIndex = new Map(base.ciIndex);
    // /y/ and /ɛ̃ː/ already have states in the four-language model.
    // Give their new readings private keys so a mixed search can use
    // both sets without changing the shipped trees or their alignment.
    const packUnits = new Map();
    const packSymbols = new Map();
    for (const symbol of supplement.units) {
      if (base.ciIndex.has(`${symbol}#0`)) {
        const unit = `pack:${symbol}`;
        packUnits.set(symbol, unit);
        packSymbols.set(unit, symbol);
      }
    }
    for (let i = 0; i < 3; i++) {
      ciIndex.set(`ɛ̃#${i}`, base.ciIndex.get(`ɛ̃ː#${i}`));
      ciIndex.set(`œ̃#${i}`, base.ciIndex.get(`ɛ̃ː#${i}`));
    }
    for (const [key, state] of supplement.ciIndex) {
      const index = base.ciIndex.has(key) ? `pack:${key}` : key;
      ciIndex.set(index, base.states + state);
      // Frame-score calibration for the single Gaussian against the
      // context-dependent mixtures in the original model.
      const shift = key.includes('ː') ? 5 : 2;
      supplement.norm[supplement.first[state]] += shift;
    }
    cached.set(base, {
      ...base,
      base,
      packUnits,
      packSymbols,
      ciIndex,
      stay: join(base.stay, supplement.stay),
      go: join(base.go, supplement.go),
      supplement,
      states: base.states + supplement.states,
    });
  }
  return cached.get(base);
}
