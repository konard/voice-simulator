/** Trace paired effort ramps on identical words. Unlicense. */
import { render } from '../tests/helpers/prosody-material.js';
import { recognize } from '../tests/helpers/recognition-modes.js';
for (const preset of ['male', 'female', 'child']) {
  for (const label of ['crescendo', 'diminuendo', 'control', 'step']) {
    const words = 'one two three four five six';
    const text =
      label === 'control'
        ? words
        : label === 'step'
          ? 'one two three [soft]four five six[/soft]'
          : `[${label}]${words}[/${label}]`;
    const { audio } = render(text, 'en', preset, {
      markup: true,
      headroom: 12,
    });
    const show = (v) => Math.round(v * 10) / 10;
    const result = recognize(audio, 'en', {
      voice: { head: audio.head },
      trace: (e) => {
        if (e.stage === 'words') {
          console.log(
            preset,
            label,
            'pitch',
            e.labels.map((l) => show(l.pitchEffort)).join(' '),
            'level',
            e.features.map((w) => show(w.level)).join(' '),
            'energy',
            e.labels.map((l) => show(l.E)).join(' '),
            'quality',
            e.labels.map((l) => l.quality?.notation ?? '-').join(' ')
          );
        }
      },
    });
    console.log(result.modes.map((m) => m.notation).join(' '));
  }
}
