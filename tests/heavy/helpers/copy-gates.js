/** Validate the complete recording × tier matrix before evaluating gates. */
import { validDistance } from './voice-fit-report.js';

export function copyFailures(rows, recordings, tiers, limits) {
  const expected = new Set(
    recordings.flatMap(({ id }) => tiers.map((tier) => `${id}/${tier}`))
  );
  if (!expected.size || expected.size !== recordings.length * tiers.length) {
    throw new Error('Empty or duplicate golden inputs');
  }
  const failures = [];
  for (const { id, tier, f0, timingError, mcd } of rows) {
    if (!expected.delete(`${id}/${tier}`)) {
      throw new Error(`Unexpected or duplicate measurement for ${id}/${tier}`);
    }
    const metrics = {
      f0RmseCents: f0?.rmseCents,
      voicingError: f0?.vde,
      timingErrorMs: timingError,
      mcdDb: mcd,
    };
    const missed = [];
    for (const [key, value] of Object.entries(metrics)) {
      const limit = limits[key];
      if (!validDistance(limit) || (key === 'voicingError' && limit > 1)) {
        throw new Error(`Invalid copy threshold for ${key}`);
      }
      if (!validDistance(value) || value > limit) {
        missed.push(key);
      }
    }
    if (missed.length) {
      failures.push({ id, tier, missed });
    }
  }
  if (expected.size) {
    throw new Error(
      `Missing golden measurements for ${[...expected].join(', ')}`
    );
  }
  return failures;
}

export function improvedDistance(readings) {
  return (
    readings.length > 1 &&
    readings.every(validDistance) &&
    readings[0] > 0 &&
    readings.at(-1) <= 0.9 * readings[0] &&
    readings.slice(1).every((distance, i) => distance <= readings[i])
  );
}
