import { describe, it, expect } from 'test-anywhere';
import { HEAD_PARAMETERS, HEAD_PRESET_NAMES } from '../src/index.js';
import {
  initialPreset,
  PRESET_GROUPS,
} from '../examples/universal-app/src/voice-presets.js';
import {
  detectLocale,
  parameterLabel,
  strings,
} from '../examples/universal-app/src/i18n.js';

describe('example app i18n', () => {
  it('picks Russian for ru browsers and English otherwise', () => {
    expect(detectLocale(['ru-RU', 'en'])).toBe('ru');
    expect(detectLocale(['en-US', 'RU'])).toBe('ru');
    expect(detectLocale(['de-DE'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });

  it('has the same keys in every locale', () => {
    const english = strings('en');
    const russian = strings('ru');

    expect(Object.keys(russian).sort()).toEqual(Object.keys(english).sort());
    expect(Object.keys(russian.groups).sort()).toEqual(
      Object.keys(english.groups).sort()
    );
    expect(Object.keys(russian.copyStates).sort()).toEqual(
      Object.keys(english.copyStates).sort()
    );
    expect(Object.keys(russian.themes).sort()).toEqual(
      Object.keys(english.themes).sort()
    );
    expect(Object.keys(russian.presets).sort()).toEqual(
      Object.keys(english.presets).sort()
    );
    expect(Object.keys(russian.features).sort()).toEqual(
      Object.keys(english.features).sort()
    );
    expect(Object.keys(russian.units).sort()).toEqual(
      Object.keys(english.units).sort()
    );
    expect(Object.keys(russian.accents).sort()).toEqual(
      Object.keys(english.accents).sort()
    );
    expect(strings('xx')).toBe(english);
  });

  it('defaults to California and preserves shared voices', () => {
    expect(initialPreset('')).toBe('californiaMale');
    expect(initialPreset('?preset=unknown')).toBe('californiaMale');
    expect(initialPreset('?seed=abc')).toBe('any');
    for (const name of HEAD_PRESET_NAMES) {
      expect(initialPreset(`?seed=abc&preset=${name}`)).toBe(name);
    }
    expect(Object.values(PRESET_GROUPS).flat().sort()).toEqual(
      [...HEAD_PRESET_NAMES].sort()
    );
    for (const locale of ['en', 'ru']) {
      for (const key of Object.keys(PRESET_GROUPS)) {
        expect(typeof strings(locale).presetGroups[key]).toBe('string');
      }
    }
  });

  it('labels every head parameter and parameter group', () => {
    const english = strings('en');

    for (const parameter of HEAD_PARAMETERS) {
      expect(parameterLabel(parameter, 'en')).toBe(parameter.label);
      const russian = parameterLabel(parameter, 'ru');
      expect(russian.length > 0).toBe(true);
      expect(russian === parameter.label).toBe(false);
      expect(typeof english.groups[parameter.group]).toBe('string');
    }
    for (const name of HEAD_PRESET_NAMES) {
      expect(typeof english.presets[name]).toBe('string');
      expect(typeof strings('ru').presets[name]).toBe('string');
    }
  });
});
