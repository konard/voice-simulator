/** Validate the complete recording × tier matrix before evaluating gates. */
import { tractCoverage, validDistance } from './voice-fit-report.js';

export class InvalidCopyEvidence extends Error {}

function missedMetrics({ f0, timingError, mcd }, limits) {
  const metrics = {
    f0RmseCents: f0?.rmseCents,
    voicingError: f0?.vde,
    timingErrorMs: timingError,
    mcdDb: mcd,
  };
  const missed = [];
  for (const [key, value] of Object.entries(metrics)) {
    const limit = limits?.[key];
    if (!validDistance(limit) || (key === 'voicingError' && limit > 1)) {
      throw new InvalidCopyEvidence(`Invalid copy threshold for ${key}`);
    }
    if (!validDistance(value) || value > limit) {
      missed.push(key);
    }
  }
  return missed;
}

export function copyFailures(rows, recordings, tiers, limits) {
  const expected = new Set(
    recordings.flatMap(({ id }) => tiers.map((tier) => `${id}/${tier}`))
  );
  if (!expected.size || expected.size !== recordings.length * tiers.length) {
    throw new InvalidCopyEvidence('Empty or duplicate golden inputs');
  }
  const failures = [];
  for (const row of rows) {
    const { id, tier } = row ?? {};
    if (
      typeof id !== 'string' ||
      typeof tier !== 'string' ||
      !expected.delete(`${id}/${tier}`)
    ) {
      throw new InvalidCopyEvidence(
        `Unexpected or duplicate measurement for ${id}/${tier}`
      );
    }
    const missed = missedMetrics(row, limits);
    if (missed.length) {
      failures.push({ id, tier, missed });
    }
  }
  if (expected.size) {
    throw new InvalidCopyEvidence(
      `Missing golden measurements for ${[...expected].join(', ')}`
    );
  }
  return failures;
}

export function improvedDistance(readings) {
  return (
    Array.isArray(readings) &&
    readings.length > 1 &&
    readings.every(validDistance) &&
    readings[0] > 0 &&
    readings.at(-1) <= 0.9 * readings[0] &&
    readings.slice(1).every((distance, i) => distance <= readings[i])
  );
}

export function refinementSummary(rows) {
  const valid = rows.filter(
    ({ base, refined }) => validDistance(base) && validDistance(refined)
  );
  const improved = valid.filter(({ base, refined }) => refined < base).length;
  return { improved, total: rows.length, invalid: rows.length - valid.length };
}

/** Absent evidence cannot establish a measured miss. */
export function meetsRefinementLimit({ improved, total, invalid }, limit) {
  if (!total || !validDistance(limit) || limit > 1) {
    return null;
  }
  return !invalid && (total - improved) / total <= limit;
}

/** Convergence alone says nothing about accuracy or uncertainty coverage. */
export function recoveryFailures({ id, truth, last, uncertainty }) {
  const failures = [];
  for (const [key, threshold] of [
    ['vocalTractLength', 0.03],
    ['pitch', 0.02],
    ['speechRate', 0.05],
  ]) {
    const error = last?.[key];
    const reference = truth?.[key];
    if (
      !validDistance(error) ||
      !validDistance(reference) ||
      reference === 0 ||
      error > threshold * reference
    ) {
      failures.push({ id, key, error, threshold });
    }
    const sd = uncertainty?.[key];
    if (!tractCoverage({ value: error, sd }, 0)) {
      failures.push({ id, key, error, sd });
    }
  }
  return failures;
}
