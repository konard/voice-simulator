/** Copy-synthesis regressions at the 16 kHz minimal tier. Unlicense. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'test-anywhere';
import { runCli } from '../bin/voice-simulator.js';
import { measureTiers } from '../scripts/copy-report.mjs';
import { toPlanModes } from '../src/recognition/modes.js';
import {
  applyMeasuredVoicing,
  applyPitch,
  matchLoudness,
  preservePauses,
  renderedRmsTrack,
  repairOctaves,
  rmsTrack,
} from '../src/session/copy-prosody.js';
import {
  chooseSource,
  modalSource,
  selectTimedSource,
} from '../src/session/copy-source.js';
import { selectRefinement } from '../src/session/copy-refinement.js';
import { planRecording, scorePlan } from '../src/session/score.js';
import { groupPhones, warpPlan } from '../src/session/warp.js';
import {
  copyRecording,
  encodeWav,
  errorRate,
  f0Errors,
  getAudioTier,
  loadVoice,
  pitchTrack,
  planUtterance,
  presetHeadConfig,
  renderPlan,
  renderScore,
  saveVoice,
  synthesize,
  toScore,
} from '../src/index.js';
import { rmsLevel } from '../src/metrics/distortion.js';

const sampleRate = 16000;
const options = { tier: 'minimal', sampleRate, seed: 1, engine: 'js' };
const draft = { sampleRate, sections: 22, seed: 1, engine: 'js' };
const near = (actual, expected, limit) =>
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= limit,
    `${actual} outside ${expected} ± ${limit}`
  );

function vowelWithPitch(duration = 0.85) {
  const plan = planUtterance('aː', {
    head: { pitch: 125, vibrato: 0 },
    durations: [duration],
  });
  for (let i = 0; i < plan.frameCount; i++) {
    plan.channels.f0[i] = 100 + (50 * i) / (plan.frameCount - 1);
  }
  return plan;
}

function medianPitch(samples) {
  const values = pitchTrack(samples, sampleRate)
    .filter((hz) => hz > 0)
    .sort();
  return values[Math.floor(values.length / 2)];
}

it('keeps loudness windows intact across renderer blocks', () => {
  const plan = vowelWithPitch();
  for (const rate of [8000, 16000]) {
    const settings = { ...draft, sampleRate: rate };
    const audio = renderPlan(plan, settings);
    assert.ok(audio.length > 4096 && audio.length % 4096 > 0);
    assert.deepEqual(
      renderedRmsTrack(plan, settings),
      rmsTrack(audio, rate, plan.frameCount, plan.frameRate)
    );
  }
});

it('fits aspiration in whispery speech without erasing the mode', () => {
  const voice = saveVoice({ pitch: 230 });
  const quiet = saveVoice({ pitch: 230, aspirationLevel: 0.25 });
  const modes = [
    { from: 0, to: 1, start: 0, end: 0.45, phonation: { whisper: 0.5 } },
  ];
  const recognition = {
    ipa: 'iː',
    languages: [{ language: 'en' }],
    modes,
    segments: [{ ipa: 'iː', start: 0, end: 0.45 }],
  };
  for (const expected of [quiet, voice]) {
    const plan = warpPlan(
      planRecording(recognition.ipa, 'en', expected, modes),
      recognition.segments,
      { duration: 0.45 }
    );
    const samples = renderPlan(plan, draft);
    const events = [];
    const alternatives = [];
    const fitted = chooseSource(
      { voice, recognition },
      samples,
      sampleRate,
      1,
      {
        trace: (event) => events.push(event),
        onAlternative: (v) => alternatives.push(v),
      }
    );
    assert.equal(alternatives.length, expected === quiet ? 1 : 0);
    if (alternatives.length) {
      assert.equal(loadVoice(alternatives[0]).head.aspirationLevel, 1);
    }
    assert.equal(events.length, 1);
    const { stage, fittedError, modalError, quieterError } = events[0];
    assert.equal(stage, 'copy-source');
    assert.equal(
      quieterError < Math.min(fittedError, modalError),
      expected === quiet
    );
    assert.equal(
      loadVoice(fitted).head.aspirationLevel,
      loadVoice(expected).head.aspirationLevel
    );
    assert.equal(modes[0].phonation.whisper, 0.5);
    assert.equal(loadVoice(voice).head.aspirationLevel, 1);
  }
});

it('checks the quieter source against syllable starts on replay', () => {
  for (const [quietMs, standardMs, expected] of [
    [418.9, 237.8, 'standard'],
    [114, 298.5, 'quiet'],
    [12, 12, 'quiet'],
    [null, 71, 'standard'],
    [24, null, 'quiet'],
    [null, null, 'quiet'],
  ]) {
    const quieter = { score: 'quiet', metrics: { timingError: quietMs } };
    const standard = {
      score: 'standard',
      metrics: { timingError: standardMs },
    };
    const events = [];
    const result = selectTimedSource(quieter, standard, (event) =>
      events.push(event)
    );
    assert.equal(result, expected === 'standard' ? standard : quieter);
    assert.deepEqual(events, [
      {
        stage: 'copy-timing',
        quieterMs: quietMs,
        standardMs,
        reducedAspiration: expected === 'quiet',
      },
    ]);
  }
});

it('leaves full whispers and copies without gain matching out of the aspiration search', () => {
  const voice = saveVoice({ pitch: 180 });
  const samples = renderPlan(vowelWithPitch(0.45), draft);
  const partial = {
    from: 0,
    to: 1,
    start: 0,
    end: 0.45,
    phonation: { whisper: 0.5 },
  };
  const full = {
    from: 1,
    to: 2,
    start: 0.45,
    end: 0.9,
    phonation: { whisper: 1 },
  };
  for (const [modes, loudness] of [
    [[partial], false],
    [[partial, full], true],
  ]) {
    const recognition = {
      ipa: 'aː aː',
      languages: [{ language: 'en' }],
      modes,
      segments: [],
    };
    const result = chooseSource(
      { voice, recognition },
      samples,
      sampleRate,
      1,
      {
        impose: { loudness },
        trace: () => assert.fail('unexpected aspiration comparison'),
      }
    );
    assert.equal(loadVoice(result).head.aspirationLevel, 1);
  }
});

it('selects the measured glottal noise without losing fitted anatomy or pronunciation', () => {
  const voice = saveVoice({
    preset: 'female',
    head: { pitch: 184, vocalTractLength: 15.3, breathiness: 0.9, jitter: 3 },
    articulationOffsets: { a: { height: 0.04 } },
  });
  const modal = modalSource(voice);
  assert.deepEqual(modal.articulationOffsets, voice.articulationOffsets);
  assert.deepEqual(modal.anatomy, voice.anatomy);
  assert.equal(modal.preset, voice.preset);
  assert.notDeepEqual(voice, modal);
  const recognition = {
    ipa: 'aː',
    languages: [{ language: 'en' }],
    modes: [],
    segments: [{ ipa: 'aː', start: 0, end: 0.45 }],
  };
  for (const expected of [modal, voice]) {
    const plan = warpPlan(
      planRecording(recognition.ipa, 'en', expected, []),
      recognition.segments,
      { duration: 0.45 }
    );
    const samples = renderPlan(plan, draft);
    assert.deepEqual(
      chooseSource({ voice, recognition }, samples, sampleRate, 1),
      expected
    );
  }
});

describe('copy controls', () => {
  it('keeps measured durations', () => {
    const plan = planUtterance('ˈmama');
    const measurements = groupPhones(plan.segments).map(
      ({ token, start, end }) => ({
        ipa: token.symbol,
        start: start * 1.5,
        end: end * 1.5,
      })
    );
    const result = groupPhones(warpPlan(plan, measurements).segments);
    for (const [index, group] of result.entries()) {
      near(
        group.end - group.start,
        measurements[index].end - measurements[index].start,
        1 / plan.frameRate
      );
    }
    const stop = planUtterance('ta');
    const stretched = warpPlan(
      stop,
      groupPhones(stop.segments).map(({ token, start, end }) => ({
        ipa: token.symbol,
        start: 10 * start,
        end: 10 * end,
      }))
    );
    near(
      stretched.segments.find(({ kind }) => kind === 'release').duration,
      stop.segments.find(({ kind }) => kind === 'release').duration,
      1e-9
    );
    assert.equal(stretched.warnings.length, 2);
  });

  it('returns to a measured phone boundary after an earlier clamp', () => {
    const plan = planUtterance('ama');
    const measured = [
      { ipa: 'a', start: 0, end: 0.005 },
      { ipa: 'm', start: 0.005, end: 0.135 },
      { ipa: 'a', start: 0.135, end: 0.2 },
    ];
    const warped = warpPlan(plan, measured);
    const phones = groupPhones(warped.segments);
    assert.ok(phones[0].end > measured[0].end);
    near(phones[1].end, measured[1].end, 1e-9);
    near(phones[2].start, measured[2].start, 1e-9);
  });

  it('imposes the measured pitch', () => {
    const source = vowelWithPitch();
    const target = planUtterance('aː', {
      head: source.head,
      durations: [0.85],
    });
    const original = renderPlan(source, draft);
    applyPitch(target, original, sampleRate, []);
    const copy = renderPlan(target, draft);
    const measurement = f0Errors(
      pitchTrack(original, sampleRate),
      pitchTrack(copy, sampleRate)
    );
    near(measurement.rmseCents, 0, 30);
  });

  it('copies and replays acoustic pitch in falsetto', () => {
    const modes = [
      { from: 0, to: 1, start: 0, end: 0.85, phonation: { falsetto: 1 } },
    ];
    const settings = {
      head: { pitch: 125, vibrato: 0 },
      durations: [0.85],
      modes: toPlanModes(modes),
    };
    const source = planUtterance('aː', settings);
    const target = planUtterance('aː', settings);
    const original = renderPlan(source, draft);
    const pitch = medianPitch(original);
    near(pitch, 250, 5);

    applyPitch(target, original, sampleRate, modes);
    near(medianPitch(renderPlan(target, draft)), pitch, 5);
    const score = toScore(
      target,
      { words: [], languages: [], modes },
      saveVoice(target.head)
    );
    near(score.f0.values[Math.floor(score.f0.values.length / 2)], pitch, 5);
    near(medianPitch(renderScore(score, options).samples), pitch, 5);
  });

  it('repairs an octave jump', () => {
    const values = new Float32Array(64).fill(120);
    values.fill(240, 24, 29);
    assert.deepEqual(
      repairOctaves(values, 200),
      new Float32Array(64).fill(120)
    );
  });

  it('raises a vowel by 6 dB when the loudness doubles', () => {
    const plan = vowelWithPitch();
    const source = renderPlan(plan, draft);
    plan.channels.loudness = plan.channels.loudness.map((value) => 2 * value);
    const louder = renderPlan(plan, draft);
    near(20 * Math.log10(rmsLevel(louder) / rmsLevel(source)), 6, 1);
  });

  it('round-trips a score and replays pitch edits', () => {
    const plan = vowelWithPitch();
    const modes = [
      {
        from: 0,
        to: 1,
        start: 0,
        end: plan.duration,
        notation: null,
        confidence: 1,
        phonation: { tension: 0.5 },
      },
    ];
    const score = toScore(
      plan,
      { words: [], languages: [], modes },
      saveVoice(plan.head)
    );
    assert.deepEqual(score.modes, modes);
    const output = renderScore(score, options);
    const decoded = JSON.parse(JSON.stringify(score));
    assert.deepEqual(renderScore(decoded, options).samples, output.samples);
    assert.deepEqual(
      renderScore({ ...decoded, ipa: undefined }, options).samples,
      output.samples
    );
    decoded.f0.values = decoded.f0.values.map((value) => value * 2 ** (2 / 12));
    const higher = renderScore(decoded, options);
    near(
      12 * Math.log2(medianPitch(higher.samples) / medianPitch(output.samples)),
      2,
      0.2
    );
    decoded.segments[0].ipa = 'i';
    const editedPhone = renderScore(decoded, options);
    assert.notDeepEqual(editedPhone.samples, higher.samples);
    decoded.segments[0].start += 0.1;
    assert.notDeepEqual(
      renderScore(decoded, options).samples,
      editedPhone.samples
    );
  });
});

it('matches the measured level in the telephone renderer', () => {
  const settings = { ...getAudioTier('telephone'), seed: 1, engine: 'js' };
  const plan = () => planUtterance('uː', { head: { pitch: 125, vibrato: 0 } });
  const original = plan();
  const copy = plan();
  original.channels.loudness = original.channels.loudness.map(
    (gain) => 2 * gain
  );
  const samples = renderPlan(original, settings);

  matchLoudness(copy, samples, settings.sampleRate, settings.seed, settings);

  const level = rmsLevel(renderPlan(copy, settings));
  near(20 * Math.log10(level / rmsLevel(samples)), 0, 0.6);
});

it('distinguishes recording margins from quiet speech and short dips', () => {
  const gains = new Float32Array(50).fill(1);
  const values = new Float64Array(50).fill(-Infinity);
  preservePauses(gains, { values, threshold: -Infinity }, 200);
  assert.ok(gains.every((gain) => gain === 1));
  values.fill(-60, 10, 40);
  values.fill(-90, 20, 27);
  preservePauses(gains, { values, threshold: -50 }, 200);
  assert.ok(gains.slice(0, 9).every((gain) => gain === 0));
  assert.equal(gains[9], 0.5);
  assert.ok(gains.slice(10, 40).every((gain) => gain === 1));
  assert.equal(gains[40], 0.5);
  assert.ok(gains.slice(41).every((gain) => gain === 0));
});

it('keeps sustained recorded silence through level matching and score replay', () => {
  const plan = vowelWithPitch();
  const samples = renderPlan(plan, draft);
  const window = (audio, start, end) =>
    audio.subarray(
      Math.round(start * sampleRate),
      Math.round(end * sampleRate)
    );
  window(samples, 0.3, 0.6).fill(0);
  window(samples, 0.7, 0.71).fill(0);
  matchLoudness(plan, samples, sampleRate, 1);
  const score = toScore(
    plan,
    { words: [], languages: [], modes: [] },
    saveVoice(plan.head)
  );
  const replay = scorePlan(JSON.parse(JSON.stringify(score)));
  for (const candidate of [plan, replay]) {
    const output = renderPlan(candidate, draft);
    const before = rmsLevel(window(output, 0.15, 0.25));
    assert.ok(before > 0);
    assert.ok(rmsLevel(window(output, 0.42, 0.55)) < before * 0.01);
    assert.ok(rmsLevel(window(output, 0.65, 0.75)) > before * 0.1);
    assert.ok(
      candidate.channels.loudness[Math.round(0.705 * plan.frameRate)] > 0
    );
  }
});

it('preserves planned voicing when there is no pitch evidence', () => {
  const plan = vowelWithPitch(0.2);
  const before = plan.channels.voicing.slice();
  const silence = new Float32Array(sampleRate / 5);
  assert.equal(applyPitch(plan, silence, sampleRate, [], true), undefined);
  assert.deepEqual(plan.channels.voicing, before);
});

it('copies the pitch in a whispery voice and keeps full whisper excitation', () => {
  const voice = saveVoice(presetHeadConfig('male'));
  const language = 'en';
  const samples = renderPlan(
    planUtterance('aː', { head: { pitch: 195, vibrato: 0 }, durations: [1.3] }),
    draft
  );
  for (const whisper of [0.5, 1]) {
    const span = { from: 1, to: 2, phonation: { whisper } };
    const plan = planRecording('aː aː aː', language, voice, [span]);
    const { start, end } = plan.segments.filter((s) => s.kind === 'vowel')[1];
    const modes = [{ ...span, start, end }];
    const middle = Math.round(((start + end) / 2) * plan.frameRate);
    const measured = applyPitch(plan, samples, sampleRate, modes, true);
    const score = toScore(
      plan,
      { words: [], languages: [{ language }], modes },
      voice
    );
    score.voicing = measured;
    const replay = scorePlan(JSON.parse(JSON.stringify(score)));
    for (const candidate of [plan, replay]) {
      assert.ok(candidate.channels.voicing[middle] > 0.9);
      near(candidate.channels.whisper[middle], whisper, 0.01);
      const output = renderPlan(candidate, draft);
      const frame = Math.round((middle / plan.frameRate - 0.02) * 100);
      const window = output.subarray(frame * 160, (frame + 4) * 160);
      assert.ok(rmsLevel(window) > 1e-5);
      if (whisper === 1) {
        assert.equal(pitchTrack(output, sampleRate)[frame], 0);
      } else {
        const inputHz = pitchTrack(samples, sampleRate)[frame];
        near(candidate.channels.f0[middle], inputHz, 5);
        // Turbulence can make a pitch tracker pick a subharmonic. Check
        // directly for repetition at the input period in the rendered audio.
        const lag = Math.round(sampleRate / inputHz);
        const correlation = window
          .subarray(lag)
          .reduce((sum, v, i) => sum + v * window[i], 0);
        const power = window.subarray(lag).reduce((sum, v) => sum + v * v, 0);
        assert.ok(correlation > 0.5 * power, String(correlation / power));
      }
    }
  }
});

it('recovers measured vibration over a misheard voiceless consonant', () => {
  const plan = planUtterance('sː', {
    head: { pitch: 125, vibrato: 0 },
    durations: [0.4],
  });
  const samples = renderPlan(vowelWithPitch(0.4), draft);
  const index = Math.round(plan.frameRate * 0.2);
  assert.equal(plan.channels.voicing[index], 0);
  const voicing = applyPitch(plan, samples, sampleRate, [], true);
  assert.ok(plan.channels.voicing[index] > 0.45);
  const score = toScore(
    plan,
    { words: [], languages: [], modes: [] },
    saveVoice(plan.head)
  );
  score.voicing = voicing;
  const replay = scorePlan(JSON.parse(JSON.stringify(score)));
  assert.equal(replay.channels.voicing[index], plan.channels.voicing[index]);
  delete score.voicing.floor;
  assert.equal(scorePlan(score).channels.voicing[index], 0);
  score.voicing.floor = 1.2;
  assert.throws(() => scorePlan(score), /voicing/u);
});

it('sustains a recorded vowel across a gap left by the phone stretch limit', () => {
  const voice = saveVoice(vowelWithPitch().head);
  const measured = [
    { ipa: 'a', start: 0, end: 0.95 },
    { ipa: 'a', start: 0.95, end: 1.06 },
  ];
  const makePlan = () =>
    warpPlan(planRecording('aa', 'en', voice, []), measured);
  const plan = makePlan();
  const middle = Math.round(0.65 * plan.frameRate);
  assert.equal(plan.warnings.length, 1);
  assert.equal(plan.channels.loudness[middle], 0);
  const samples = renderPlan(vowelWithPitch(1), draft);
  const voicing = applyPitch(plan, samples, sampleRate, [], true);
  const score = toScore(
    plan,
    { words: [], languages: [{ language: 'en' }], modes: [] },
    voice
  );
  score.voicing = voicing;
  assert.equal(score.segments[0].end, plan.warnings[0].duration);
  assert.equal(score.segments[1].start, 0.95);
  const replay = scorePlan(JSON.parse(JSON.stringify(score)));
  for (const candidate of [plan, replay]) {
    const output = renderPlan(candidate, draft);
    assert.ok(candidate.channels.lungPressure[middle] > 0);
    assert.ok(pitchTrack(output, sampleRate)[65] > 0);
  }
  score.loudness.values.fill(0);
  assert.equal(scorePlan(score).channels.lungPressure[middle], 0);
  samples.fill(0, Math.round(0.4 * sampleRate), Math.round(0.96 * sampleRate));
  const quiet = makePlan();
  applyPitch(quiet, samples, sampleRate, [], true);
  assert.equal(quiet.channels.loudness[middle], 0);
});

it('keeps brief closures, silence and whispers beside sustained conflicts', () => {
  const plan = vowelWithPitch(0.85);
  const { voicing, loudness, whisper } = plan.channels;
  const frames = Math.ceil(0.1 * plan.frameRate);
  voicing.fill(0);
  loudness.fill(1);
  loudness.fill(0, frames, frames * 2);
  whisper.fill(1, frames * 2, frames * 3);
  voicing[frames * 4 - 1] = 1;
  applyMeasuredVoicing(plan, new Float32Array(plan.frameCount).fill(1), 0.5);
  assert.equal(voicing[0], 0.5);
  assert.equal(voicing[frames - 1], 0.5);
  assert.ok(voicing.slice(frames, frames * 4 - 1).every((v) => v === 0));
  assert.equal(voicing[frames * 4 - 1], 1);
  assert.equal(voicing[frames * 4], 0.5);
});

it('copies a delayed vowel onset outside the telephone tier', () => {
  const plan = vowelWithPitch(0.65);
  const samples = renderPlan(plan, draft);
  samples.fill(0, 0, Math.round(0.225 * sampleRate));
  const settings = {
    ...options,
    tier: 'medium',
    voice: saveVoice(plan.head),
    languages: ['en'],
  };
  const { score, samples: copied } = copyRecording(
    samples,
    sampleRate,
    settings
  );
  assert.ok(score.voicing.values[0] < 0.01);
  assert.ok(score.voicing.values[Math.round(0.35 * score.voicing.rate)] > 0.99);
  const replay = renderScore(JSON.parse(JSON.stringify(score)), settings);
  assert.deepEqual(replay.samples, copied);
  const track = pitchTrack(copied, sampleRate);
  assert.ok(track.slice(0, 16).every((hz) => hz === 0));
  assert.ok(track.slice(30, 55).some((hz) => hz > 0));
});

it('replays measured stretches without vocal fold vibration', () => {
  const settings = { ...getAudioTier('telephone'), seed: 1, engine: 'js' };
  const plan = vowelWithPitch();
  const samples = renderPlan(plan, settings);
  samples.fill(0, 0, Math.round(0.35 * settings.sampleRate));

  const voicing = applyPitch(plan, samples, settings.sampleRate, [], true);
  const score = toScore(
    plan,
    { words: [], languages: [], modes: [] },
    saveVoice(plan.head)
  );
  score.voicing = voicing;
  const recorded = JSON.parse(JSON.stringify(score));
  const track = pitchTrack(
    renderScore(recorded, { tier: 'telephone', engine: 'js' }).samples,
    settings.sampleRate
  );
  assert.equal(track.slice(4, 20).filter((hz) => hz > 0).length, 0);
  assert.ok(track.slice(50, 75).some((hz) => hz > 0));
});

async function checkVerboseCopy({
  input,
  output,
  voice,
  args,
  io,
  errors,
  logs,
}) {
  const status = await runCli(
    [
      'copy',
      input,
      '-o',
      output,
      '--voice',
      voice,
      '--languages',
      'en',
      '--transcript',
      'ah',
      '--match-spectrum',
      '--verbose',
      '--json',
      ...args,
    ],
    io
  );
  assert.equal(status, 0, errors.join('\n'));
  assert.equal(JSON.parse(logs.at(-1)).text, 'ah');
  const events = errors.map((line) => JSON.parse(line));
  assert.deepEqual(
    events.map(({ stage }) => stage),
    ['copy-spectrum', 'copy-result']
  );
  assert.equal(events[1].transcript, 'supplied');
  assert.equal(events[1].sampleRate, 16000);
}

describe('copy synthesis', () => {
  it('reports copy metrics for each requested tier', () => {
    const item = {
      id: 'silence',
      ipa: '',
      samples: new Float32Array(sampleRate / 5),
      sampleRate,
    };
    const rows = Array.from(
      measureTiers(item, ['minimal', 'telephone'], {
        ...options,
        voice: saveVoice({ pitch: 125 }),
      })
    );
    assert.deepEqual(
      rows.map(({ tier }) => tier),
      ['minimal', 'telephone']
    );
    assert.ok(rows.every(({ mcd }) => Number.isFinite(mcd)));
  });

  it('copies a synthetic original', () => {
    const head = presetHeadConfig('female');
    const languages = ['en'];
    const source = synthesize('Hello world.', {
      ...options,
      head,
    });
    const result = copyRecording(source.samples, sampleRate, {
      ...options,
      languages,
    });
    assert.equal(result.recognition.text, 'Hello world.');
    assert.equal(result.voice.preset, 'female');
    const phonemeError = errorRate(
      source.ipa,
      result.recognition.ipa,
      'phone'
    ).rate;
    assert.deepEqual(
      renderScore(JSON.parse(JSON.stringify(result.score)), options).samples,
      result.samples
    );
    const { rmseCents } = result.metrics.f0;
    const { timingError } = result.metrics;
    const measured = JSON.stringify({
      recognized: result.recognition.text,
      phonemeError,
      rmseCents,
      timingError,
    });
    assert.ok(
      phonemeError === 0 &&
        rmseCents !== null &&
        rmseCents <= 30 &&
        timingError !== null &&
        timingError <= 10,
      measured
    );
  });

  it('CLI copy writes audio and a score', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'voice-copy-'));
    try {
      const input = join(directory, 'in.wav');
      const output = join(directory, 'out.wav');
      const replay = join(directory, 'replay.wav');
      const score = join(directory, 'score.json');
      const voice = join(directory, 'voice.json');
      const original = renderPlan(vowelWithPitch(0.18), draft);
      writeFileSync(input, encodeWav(original, sampleRate));
      writeFileSync(voice, JSON.stringify(saveVoice({ pitch: 125 })));
      const errors = [];
      const logs = [];
      const io = {
        stderr: (line) => errors.push(line),
        stdout: (line) => logs.push(line),
      };
      const args = [
        '--tier',
        'minimal',
        '--sample-rate',
        '16000',
        '--engine',
        'js',
      ];
      assert.equal(
        await runCli(
          [
            'copy',
            input,
            '-o',
            output,
            '--score',
            score,
            '--voice',
            voice,
            '--languages',
            'en',
            '--json',
            ...args,
          ],
          io
        ),
        0,
        errors.join('\n')
      );
      assert.equal(
        JSON.parse(readFileSync(score)).format,
        'voice-simulator/score'
      );
      assert.ok(JSON.parse(logs.at(-1)).metrics);
      assert.equal(
        await runCli(
          ['copy', '--from-score', score, '-o', replay, '--engine', 'js'],
          io
        ),
        0,
        errors.join('\n')
      );
      assert.deepEqual(readFileSync(output), readFileSync(replay));
      assert.deepEqual(errors, []);
      await checkVerboseCopy({ input, output, voice, args, io, errors, logs });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

it('backs off a draft that worsens the final aligned spectral distance', () => {
  const voice = saveVoice(presetHeadConfig('male'));
  const plan = planRecording('aː', 'en', voice, []);
  const score = toScore(
    plan,
    { languages: [{ language: 'en' }], words: [], modes: [] },
    voice
  );
  const refined = scorePlan(score);
  const start = refined.channels.height[0];
  refined.channels.height[0] = start < 0.5 ? 1 : 0;
  const halfway = (start + refined.channels.height[0]) / 2;
  function evaluate(target) {
    return (trial) => {
      const height = trial.articulation?.height.values[0] ?? start;
      return { score: trial, metrics: { lsd: Math.abs(height - target) } };
    };
  }
  assert.equal(selectRefinement(score, refined, evaluate(start)).score, score);
  const best = selectRefinement(score, refined, evaluate(halfway));
  assert.equal(best.score.articulation.height.values[0], halfway);
  assert.equal(best.metrics.lsd, 0);
  assert.equal(score.articulation, undefined);
});
