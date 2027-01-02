// Compare the two language-specific session misses from the archived copy run.
// Keep the same renderer and samples when supplying a known transcript.
import { f0Errors, pitchTrack } from '../src/metrics/pitch.js';
import { errorRate } from '../src/metrics/text.js';
import { copyRecording } from '../src/session/copy.js';
import { goldenRecordings, isReviewed } from '../tests/helpers/golden.js';

for await (const item of goldenRecordings()) {
  if (!['hi-01', 'ru-03'].includes(item.id)) {
    continue;
  }
  const source = pitchTrack(item.samples, item.sampleRate);
  for (const transcript of [undefined, item.text]) {
    const copy = copyRecording(item.samples, item.sampleRate, {
      tier: 'medium',
      engine: 'js',
      languages: [item.lang],
      transcript,
    });
    // Compare at the centres of the 40 ms pitch windows, 10 ms apart.
    // The official metrics additionally trim silence and align recordings.
    const { metrics, score, recognition } = copy;
    const imposed = source.map(
      (_, i) =>
        score.f0.values[Math.round(((i + 2) * score.f0.rate) / 100)] ?? 0
    );
    const rendered = pitchTrack(copy.samples, copy.sampleRate);
    console.log(
      JSON.stringify({
        id: item.id,
        transcript: Boolean(transcript),
        reviewed: isReviewed(item),
        phonemes: errorRate(item.ipa, recognition.ipa, 'phone'),
        pitch: metrics.f0.rmseCents,
        voicing: metrics.f0.vde,
        timing: metrics.timingError,
        mcd: metrics.mcd,
        sourceToScore: f0Errors(source, imposed),
        scoreToRender: f0Errors(imposed, rendered),
        chronological: f0Errors(source, rendered),
        aligned: metrics.f0,
      })
    );
  }
}
