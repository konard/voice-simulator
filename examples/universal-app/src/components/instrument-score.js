import { parseIpa } from '../../../../src/ipa/parse.js';

export const PADS = {
  kick: { ipa: 'bʊ', midi: 41 },
  snare: { ipa: 'kʃ', midi: 48 },
  hat: { ipa: 'ts', midi: 56 },
  growl: { ipa: 'ʀɔ', midi: 43 },
  chirp: { ipa: 'wi', midi: 67 },
};
export const EXERCISES = {
  sing: 'D4/lu:1 F4/a A4/i E4/o:1',
  beatbox: 'kick hat snare hat - kick snare hat',
  creatures: 'growl:1 - chirp chirp growl:1.5',
};

const PITCHES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];
export function noteName(midi) {
  return `${PITCHES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

function readStep(raw, vowel, index) {
  const match = /^([^:!]+)(?::(0?\.25|0?\.5|0?\.75|1|1\.5|2))?(!?)$/u.exec(raw);
  if (!match) {
    throw new RangeError(index);
  }
  const [, symbol, count, accent] = match;
  const beats = Number(count ?? 0.5);
  if (symbol === '-') {
    return { beats };
  }
  if (Object.hasOwn(PADS, symbol)) {
    return { ...PADS[symbol], style: symbol, beats, gain: accent ? 1 : 0.8 };
  }
  const note = /^([A-G]#?)([2-5])(?:\/(.+))?$/u.exec(symbol);
  if (!note || !PITCHES.includes(note[1])) {
    throw new RangeError(index);
  }
  const midi = (Number(note[2]) + 1) * 12 + PITCHES.indexOf(note[1]);
  const ipa = note[3] ?? vowel;
  if (midi < 36 || midi > 73 || !validSyllable(ipa)) {
    throw new RangeError(index);
  }
  return { midi, ipa, beats, style: 'sing', gain: accent ? 1 : 0.8 };
}

function validSyllable(ipa) {
  const { tokens, unknown } = parseIpa(ipa);
  return !(
    unknown.length ||
    !tokens.length ||
    tokens.length > 6 ||
    tokens.some((t) => !['vowel', 'consonant'].includes(t.kind))
  );
}

// Move the offbeat, preserving the length of each pair of eighth notes.
function swung(beat, swing) {
  const phase = beat % 1;
  return beat + (Math.min(phase, 1 - phase) * swing) / 100;
}

function checkSettings(tempo, swing, transpose, vibrato) {
  if (
    ![tempo, swing, transpose, vibrato].every(Number.isFinite) ||
    tempo <= 0 ||
    Math.abs(swing) >= 100 ||
    vibrato < 0 ||
    vibrato > 100
  ) {
    throw new RangeError('Invalid vocal score settings');
  }
}

function checkNote(seconds, hz, position) {
  if (seconds < 0.05 || seconds > 8 || hz < 60 || hz > 600) {
    throw new RangeError(position);
  }
}

export function instrumentRequest(
  score,
  { tempo = 108, swing = 0, vibrato = 15, vowel = 'a', transpose = 0 } = {}
) {
  checkSettings(tempo, swing, transpose, vibrato);
  const steps = score.trim().split(/\s+/u);
  if (steps.length > 64) {
    throw new RangeError(65);
  }
  const instrument = [];
  const words = [];
  let beat = 0;
  let rest = 0;
  const flushRest = () => {
    if (rest) {
      words.push(`(${rest.toFixed(6)})`);
      rest = 0;
    }
  };
  for (const [i, raw] of steps.entries()) {
    const step = readStep(raw, vowel, i + 1);
    const seconds =
      ((swung(beat + step.beats, swing) - swung(beat, swing)) * 60) / tempo;
    beat += step.beats;
    if (!step.ipa) {
      rest += seconds;
      if (rest > 10) {
        throw new RangeError(i + 1);
      }
      continue;
    }
    flushRest();
    words.push(step.ipa);
    const hz = 440 * 2 ** ((step.midi + transpose - 69) / 12);
    checkNote(seconds, hz, i + 1);
    instrument.push({
      seconds,
      hz,
      style: step.style,
      gain: step.gain,
      vibrato: step.style === 'sing' ? vibrato : 0,
    });
  }
  flushRest();
  if (!instrument.length) {
    throw new RangeError(1);
  }
  return {
    text: words.join(' '),
    lang: 'en',
    ipa: true,
    breaths: false,
    instrument,
  };
}
