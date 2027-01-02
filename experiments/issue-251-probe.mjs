// Compare the two language-specific session misses from the archived copy run.
// Keep the same renderer and samples when supplying a known transcript.
import { measureTiers } from '../scripts/copy-report.mjs';
import { goldenRecordings } from '../tests/helpers/golden.js';

for await (const item of goldenRecordings()) {
  if (!['hi-01', 'ru-03'].includes(item.id)) {
    continue;
  }
  for (const transcript of [undefined, item.text]) {
    const [row] = measureTiers(item, ['medium'], {
      engine: 'js',
      languages: [item.lang],
      transcript,
    });
    console.log(
      JSON.stringify({
        id: item.id,
        transcript: Boolean(transcript),
        reviewed: row.reviewed,
        phonemes: row.phonemes,
        pitch: row.f0?.rmseCents,
        voicing: row.f0?.vde,
        timing: row.timingError,
        mcd: row.mcd,
      })
    );
  }
}
