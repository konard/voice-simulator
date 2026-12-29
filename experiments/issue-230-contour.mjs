// Compare pitch in Hz in sixteen equal intervals without time warping.
// The recording and the plan have their own durations. Report zeros when
// no voiced frames fall inside an interval.
import { readFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.js';
import { loadVoice } from '../src/voice-file.js';
import { prepareUtterance } from '../src/synthesize.js';
import { intonationPhrases } from '../src/articulation/prosody.js';
import { pitchTrack } from '../src/metrics/pitch.js';

const path = 'dev/log/issues/230/pulls/231/data';
const read = (name) => JSON.parse(readFileSync(`${path}/${name}.json`));
const { head } = loadVoice(
  readFileSync('examples/issue-230/reader.json', 'utf8')
);
const rows = [...read('speech'), ...read('bookbot')];
function summary(track) {
  const voiced = track.filter((x) => x > 0).sort();
  const hz = [0.05, 0.5, 0.95].map((p) =>
    Math.round(voiced[Math.floor(p * voiced.length)])
  );
  const shape = Array.from({ length: 16 }, (_, i) => {
    const frames = track
      .slice((i * track.length) / 16, ((i + 1) * track.length) / 16)
      .filter((x) => x > 0)
      .sort();
    return Math.round(frames[Math.floor(frames.length / 2)] ?? 0);
  });
  return { hz, shape };
}
for (const { id, text } of rows) {
  const { samples, sampleRate } = decodeWav(readFileSync(`${path}/${id}.wav`));
  const { plan } = prepareUtterance(text, {
    head,
    lang: 'en',
    tier: 'wideband',
  });
  const split = intonationPhrases(plan.segments);
  console.log(
    JSON.stringify({
      id,
      reference: summary(pitchTrack(samples, sampleRate)),
      planned: summary(plan.channels.f0),
      phrases: split.map(({ nuclei, step }) => [
        step,
        Math.round((100 * nuclei[0].start) / plan.duration),
        Math.round((100 * nuclei.at(-1).end) / plan.duration),
      ]),
    })
  );
}
