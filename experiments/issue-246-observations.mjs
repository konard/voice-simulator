import {
  analyzeFrames,
  planUtterance,
  renderPlan,
  synthesize,
  presetHeadConfig,
} from '../src/index.js';
import { LANDMARK_SENTENCES } from '../scripts/landmark-material.mjs';
import { VOWELS } from '../src/ipa/inventory.js';
import {
  createObserver,
  tractModel,
} from '../src/recognition/tract-observations.js';
for (const preset of ['male', 'female']) {
  for (const rate of [16000, 8000]) {
    const head = presetHeadConfig(preset);
    const opts = {
      head,
      sampleRate: rate,
      solver: 'waveguide',
      engine: 'js',
      seed: 1,
    };
    for (const text of ['sentence', 'vowels', 'apa', 'ata', 'aka']) {
      const vs = Object.keys(VOWELS);
      const { samples: audio, plan } =
        text === 'sentence'
          ? synthesize(LANDMARK_SENTENCES[0][1], opts)
          : text === 'vowels'
            ? {
                plan: planUtterance(vs.map((v) => `${v}ː`).join(''), {
                  head,
                  durations: vs.map(() => 0.3),
                }),
              }
            : synthesize(text, { ...opts, ipa: true });
      const samples = audio ?? renderPlan(plan, opts);
      const f = analyzeFrames(samples, rate);
      const observe = createObserver(f, tractModel(f, head));
      const rows = Array.from({ length: f.count }, (_, i) =>
        observe(i).state.slice()
      );
      const get = (t, c, w = 6) =>
        rows
          .slice(Math.max(0, t - w), t + w + 1)
          .reduce((s, row) => s + row[c], 0) /
        (2 * w + 1);
      if (text === 'sentence') {
        for (const w of [0, 5, 10, 15]) {
          console.log(
            preset,
            rate,
            w,
            ['height', 'backness', 'rounding'].map((name, c) => {
              let err = 0,
                n = 0;
              for (let i = 0; i < f.count; i++) {
                if (f.speech[i] && f.periodicity[i] >= 0.45) {
                  err += (plan.channels[name][i] - get(i, c, w)) ** 2;
                  n++;
                }
              }
              return Math.sqrt(err / n);
            })
          );
        }
      } else if (text === 'vowels') {
        const missed = plan.segments
          .filter((s) => s.kind === 'vowel')
          .filter(({ start, end }) => {
            const i = Math.round((start + end) * 100);
            return (
              Math.abs(get(i, 0) - plan.channels.height[i]) > 0.15 ||
              Math.abs(get(i, 1) - plan.channels.backness[i]) > 0.2
            );
          });
        console.log(
          preset,
          rate,
          'missed',
          missed.map((s) => s.token.symbol)
        );
      } else {
        const seg = plan.segments.find((s) => s.kind === 'consonant');
        const t = Math.round((seg.start + seg.end) * 100);
        console.log(
          text,
          get(t, 3),
          get(t, 4),
          rows
            .slice(t - 8, t + 12)
            .map((x) => Math.round(x[3] * 10))
            .join(' ')
        );
      }
    }
  }
}
