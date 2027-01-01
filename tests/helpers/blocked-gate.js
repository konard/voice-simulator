/**
 * Acceptance criteria that only a human decision can unblock.
 *
 * Some criteria of an issue cannot pass as the issue specifies them: the
 * specified formula and fixture give a value outside the specified gate,
 * and only the issue author can change the formula, the fixture or the
 * gate. Such a criterion is still measured on every run. Where it fails:
 *
 * - with `BLOCKED_GATES=warn` (pull requests or manual recognition
 *   diagnostics on a non-default branch) it prints
 *   a GitHub `::warning::` annotation naming the measurement and the human
 *   action, and the test passes, so pull requests stay reviewable;
 * - everywhere else (pushes to the default branch, local runs) it throws
 *   an error with the same text, so the default branch cannot report a
 *   blocked criterion as met.
 *
 * Only a measured miss may be deferred. Missing results, invalid
 * distances, counts or shares and absent comparisons always fail.
 *
 * Once the author decides, the caller replaces this helper with a plain
 * assertion.
 */

import process from 'node:process';

/**
 * @param {{
 *   criterion: string,
 *   passed: boolean,
 *   values: number[],
 *   measured: string,
 *   warnThrough?: number, maximum known miss for a single lower-is-better reading
 *   action: string,
 *   env?: Record<string, string|undefined>,
 *   log?: (message: string) => void,
 * }} gate
 * @returns {'passed'|'warned'} what happened; throws when blocked and not
 *   deferred
 */
export function checkBlockedGate({
  criterion,
  passed,
  values,
  measured,
  warnThrough,
  action,
  env = process.env,
  log = console.warn,
}) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`Invalid measurement for "${criterion}": expected values`);
  }
  for (const [index, value] of values.entries()) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(
        `Invalid measurement for "${criterion}" at index ${index}: ${value}`
      );
    }
  }
  if (typeof passed !== 'boolean') {
    throw new Error(`Invalid comparison for "${criterion}": ${passed}`);
  }
  if (passed) {
    return 'passed';
  }
  const message =
    `Blocked acceptance criterion "${criterion}": ${measured}. ` +
    `Human action required: ${action}`;
  if (env.BLOCKED_GATES === 'warn') {
    if (
      warnThrough !== undefined &&
      (values.length !== 1 ||
        !Number.isFinite(warnThrough) ||
        values[0] > warnThrough)
    ) {
      throw new Error(
        `${message}. Measurement regressed beyond ${warnThrough}`
      );
    }
    log(`::warning title=Blocked acceptance criterion::${message}`);
    return 'warned';
  }
  throw new Error(message);
}
