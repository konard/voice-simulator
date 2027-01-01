// Unlicense. Generate independent, random phrases from the public word counts.
import { join } from 'node:path';
const directory = process.argv[2] ?? 'experiments/issue-246-frames';
mkdirSync(directory, { recursive: true });
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import {
  presetHeadConfig,
  synthesize,
  analyzeFrames,
  planUtterance,
  renderPlan,
} from '../src/index.js';
import { VOWELS } from '../src/ipa/inventory.js';
import { getCounts } from '../src/recognition/data/index.js';
import { createRandom } from '../src/random.js';
import { decoderUnit } from '../src/recognition/word-model.js';
import { TUNING } from '../scripts/decoder-tuning-material.mjs';
const random = createRandom(246);
const seq = [];
for (const lang of Object.keys(TUNING)) {
  const { ranked } = getCounts(lang);
  const texts = [...TUNING[lang]];
  for (let k = 0; k < 115; k++) {
    const words = Array.from({ length: 6 }, () =>
      ranked.name(Math.floor(6000 * random() ** 2))
    );
    texts.push(`${words.join(lang === 'zh' ? '' : ' ')}.`);
  }
  seq.push([lang, texts]);
}
for (const preset of ['male', 'female']) {
  for (const rate of [16000, 8000]) {
    const file = join(directory, preset + rate);
    writeFileSync(file, '');
    const opts = {
      head: presetHeadConfig(preset),
      sampleRate: rate,
      solver: 'waveguide',
      engine: 'js',
      seed: 246,
    };
    function add({ plan, samples }, lang) {
      const f = analyzeFrames(samples, rate);
      const units = [];
      for (const s of plan.segments) {
        const phone = s.token?.phoneme
          ? decoderUnit(s.token)
          : s.duration < 0.04
            ? ' '
            : '_';
        const last = units.at(-1);
        if (last && last.id === s.token) {
          last.to = s.end;
        } else {
          units.push({ phone, from: s.start, to: s.end, id: s.token });
        }
      }
      const labels = units.map(({ phone, from, to }) => [phone, from, to]);
      const channels = [
        'height',
        'backness',
        'rounding',
        'lipAmount',
        'tongueAmount',
        'tongueLocation',
        'velum',
      ];
      const rows = Float32Array.from({ length: f.count * 32 }, (_, i) => {
        const t = i >> 5,
          c = i % 32;
        return c < 24
          ? f.mel[t * 24 + c]
          : c === 24
            ? f.energy[t]
            : plan.channels[channels[c - 25]][Math.min(plan.frameCount - 1, t)];
      });
      appendFileSync(
        file,
        `${JSON.stringify([
          lang,
          labels,
          Buffer.from(rows.buffer).toString('base64'),
        ])}\n`
      );
    }
    for (const [language, texts] of seq) {
      console.log(preset, rate, language);
      for (const text of texts) {
        add(synthesize(text, { ...opts, language }), language);
      }
    }
    for (let k = 0; k < 6; k++) {
      const vowels = Object.keys(VOWELS)
        .map((v) => [random(), v])
        .sort(([a], [b]) => a - b)
        .map(([, v]) => v);
      const plan = planUtterance(vowels.join(''), {
        head: opts.head,
        durations: vowels.map(() => 0.23),
      });
      add({ plan, samples: renderPlan(plan, opts) }, 'ipa');
    }
  }
}
