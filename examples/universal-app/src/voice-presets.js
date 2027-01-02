import { HEAD_PRESET_NAMES } from '../../../src/head-presets.js';

const california = [
  'californiaMale',
  'californiaFemale',
  'californiaBoy',
  'californiaGirl',
];
const artistic = ['animeSpark', 'animeHero', 'noirNarrator'];

export const PRESET_GROUPS = {
  california,
  artistic,
  other: HEAD_PRESET_NAMES.filter(
    (name) => !california.includes(name) && !artistic.includes(name)
  ),
};

/** Preserve shared seed-only URLs from before California became the default. */
export function initialPreset(search = window.location.search) {
  const params = new URLSearchParams(search);
  const value = params.get('preset');
  if (HEAD_PRESET_NAMES.includes(value)) {
    return value;
  }
  return params.get('seed') ? 'any' : 'californiaMale';
}
