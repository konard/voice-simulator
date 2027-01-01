// Compare telephone band evidence for stop closures and weak pitched speech.
import {
  analyzeFrames,
  trackPitch,
  findWhisper,
  synthesize,
} from '../src/index.js';
import {
  whisperVoiceEdges,
  whisperSpeechRuns,
} from '../src/recognition/whisper.js';
import { energyRatio } from '../src/analysis/mode-features.js';
const text = 'Привет, как дела?';
const physics = process.argv[2] ?? 'continuous';
for (const tier of ['telephone', 'wideband']) {
  for (const passage of [
    text,
    `${text} [whisper]${text}[/whisper]`,
    '[whisper]Съешь же ещё этих мягких французских булок, да выпей чаю.[/whisper]',
  ]) {
    const { samples, sampleRate } = synthesize(passage, {
      physics,
      lang: 'ru',
      tier,
      head: 'random',
      preset: 'male',
      seed: 1,
      markup: true,
    });
    const frames = analyzeFrames(samples, sampleRate, { hop: 0.01 });
    const pitch = trackPitch(frames);
    const runs = whisperSpeechRuns(frames);
    console.log(tier, passage, findWhisper(samples, sampleRate, frames, pitch));
    function stats({ from, to, start, end, edge }) {
      const ratio = (a, b) =>
        energyRatio(
          samples,
          sampleRate,
          a * sampleRate,
          b * sampleRate
        ).toFixed(2);
      const periodic = frames.periodicity.slice(from, to);
      const f0 = pitch.f0.slice(from, to);
      console.log(
        edge ?? 'run',
        from,
        to,
        ratio(start, end),
        ratio(Math.max(0, start - 0.3), start),
        'periodic',
        periodic.filter((x) => x >= 0.6).length,
        'voiced',
        f0.filter((x) => x > 0).length,
        'longest',
        Math.max(
          ...Array.from(f0, (x, i) => (x > 0 && periodic[i] >= 0.6 ? '1' : '0'))
            .join('')
            .split('0')
            .map((x) => x.length)
        )
      );
    }
    for (const run of runs) {
      stats(run);
      for (const edge of whisperVoiceEdges(run, frames, pitch)) {
        if (edge.to - edge.from >= 30) {
          stats(edge);
        }
      }
    }
    if (runs.length >= 3) {
      stats({
        ...runs[0],
        to: runs.at(-1).to,
        end: runs.at(-1).end,
        edge: 'across gaps',
      });
    }
  }
}
