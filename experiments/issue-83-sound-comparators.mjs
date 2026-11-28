/** Render external KlattSyn and Pink Trombone vowel comparisons. Unlicense. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { encodeWav } from '../src/index.js';
import { createRandom } from '../src/random.js';

const sampleRate = 44100;
const f0 = 110;
const vowels = {
  a: { formants: [850, 1600, 2600], tongue: [17.5, 3.35], lips: 1.5 },
  i: { formants: [270, 2300, 3000], tongue: [26, 2.15], lips: 1.5 },
  u: { formants: [300, 870, 2250], tongue: [14, 2.2], lips: 0.65 },
};

async function klatt(input, { formants }) {
  const { demoFrameParms, generateSound } = await import(
    pathToFileURL(input).href
  );
  const random = Math.random;
  Math.random = createRandom(1);
  try {
    return generateSound({ sampleRate, glottalSourceType: 0 }, [
      {
        ...demoFrameParms,
        f0,
        duration: 1,
        oralFormantFreq: [
          ...formants,
          ...demoFrameParms.oralFormantFreq.slice(3),
        ],
      },
    ]);
  } finally {
    Math.random = random;
  }
}

function pinkTrombone(input, { tongue, lips }) {
  const html = readFileSync(input);
  const sha = createHash('sha256').update(html).digest('hex');
  if (
    sha !== '94f92caa426e9e7bd928ab82c7d0d75d297e1090411867f62dd09081f4e1cec2'
  ) {
    throw new Error('Use the Pink Trombone HTML revision in sources.json');
  }
  const script = /<script>([\s\S]+?)<\/script>/u.exec(html.toString('utf8'))[1];
  const startup = script.indexOf('document.body.style.cursor');
  const noise = script.indexOf('(function(global)');
  // Run the original DSP and skip the browser-only setup and drawing loop.
  const math = Object.create(Math);
  math.random = createRandom(1);
  const scope = createContext({
    Math: math,
    document: { getElementById: () => ({ getContext: () => ({}) }) },
    navigator: { userAgent: '' },
  });
  runInContext(script.slice(0, startup) + script.slice(noise), scope);
  const {
    AudioSystem: audio,
    Glottis: glottis,
    Tract: tract,
    TractUI: ui,
  } = scope;
  scope.UI.touchesWithMouse = [];
  scope.sampleRate = sampleRate;
  scope.autoWobble = false;
  glottis.oldFrequency = glottis.newFrequency = glottis.smoothFrequency = f0;
  glottis.UIFrequency = f0;
  glottis.setupWaveform(0);
  glottis.intensity = 1;
  tract.init();
  [ui.tongueIndex, ui.tongueDiameter] = tongue;
  ui.setRestDiameter();
  tract.restDiameter.fill(lips, tract.lipStart);
  tract.diameter.set(tract.restDiameter);
  tract.targetDiameter.set(tract.restDiameter);
  tract.calculateReflections();
  audio.blockTime = audio.blockLength / sampleRate;

  const block = new Float32Array(audio.blockLength);
  const silence = new Float32Array(audio.blockLength);
  const event = {
    inputBuffer: { getChannelData: () => silence },
    outputBuffer: { getChannelData: () => block },
  };
  const oneSecond = new Float32Array(sampleRate);
  for (let offset = 0; offset < sampleRate; offset += block.length) {
    audio.doScriptProcessor(event);
    oneSecond.set(block.subarray(0, sampleRate - offset), offset);
  }
  return oneSecond;
}

const [tool, input, vowel, output] = process.argv.slice(2);
if (!['klatt', 'pink-trombone'].includes(tool) || !vowels[vowel] || !output) {
  throw new Error(
    'Usage: node experiments/issue-83-sound-comparators.mjs <klatt|pink-trombone> <downloaded-source> <a|i|u> <output.wav>'
  );
}
const samples = await (tool === 'klatt' ? klatt : pinkTrombone)(
  input,
  vowels[vowel]
);
if (
  samples.length !== sampleRate ||
  samples.some((value) => !Number.isFinite(value))
) {
  throw new Error(`Invalid rendered ${vowel} for ${tool}`);
}
const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
if (peak === 0) {
  throw new Error(`Silent ${vowel} for ${tool}`);
}
writeFileSync(
  output,
  encodeWav(
    Float32Array.from(samples, (value) => (value * 0.8) / peak),
    sampleRate,
    { bitDepth: 16 }
  )
);
