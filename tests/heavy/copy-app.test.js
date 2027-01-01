import { writeReport } from './helpers/report.js';
import { test } from 'node:test';
import { join } from 'node:path';
import {
  assertCopyResults,
  checkAppCopy,
  playwrightChromium,
} from '../../scripts/check-app-copy.mjs';

test(
  'copies a voice from a real Chromium microphone stream',
  { timeout: 300_000 },
  async (t) => {
    if (
      process.env.REQUIRE_COPY_BROWSER !== '1' &&
      !(await playwrightChromium())
    ) {
      t.skip('Playwright Chromium is not installed');
      return;
    }
    const screenshot = join(
      process.env.HEAVY_OUT ?? 'reports/heavy',
      'copy-voice.png'
    );
    const results = await checkAppCopy({ screenshot });
    writeReport(
      'copy-app',
      results
        .map(
          ({ rate, stable, elapsed, longest }) =>
            `- CPU ×${rate} reached stable = ${stable}, elapsed ${elapsed} ms, longest task ${longest} ms`
        )
        .join('\n'),
      results
    );
    assertCopyResults(results);
  }
);
