import { describe, it, expect } from 'test-anywhere';
import {
  DEFAULT_LAYOUT,
  LAYOUTS,
  movePanel,
  readLayout,
  navigationSource,
  WORKSPACE_LABELS,
} from '../examples/universal-app/src/components/workspace-settings.js';

describe('editable workspace', () => {
  it('moves a panel without losing or duplicating any tool', () => {
    const layout = movePanel(DEFAULT_LAYOUT, 'monitor', -1);
    expect(layout.order[0]).toBe('monitor');
    expect(movePanel(layout, 'monitor', -1)).toBe(layout);
    expect(movePanel(layout, 'monitor', 1)).toEqual(DEFAULT_LAYOUT);
    for (const labels of Object.values(WORKSPACE_LABELS)) {
      const source = navigationSource(layout, labels);
      expect(
        source.indexOf('(emit monitor)') < source.indexOf('(emit speak)')
      ).toBe(true);
      for (const id of [...layout.order, 'settings']) {
        expect(source).toContain(`(emit ${id})`);
        expect(source).toContain(labels[id]);
      }
    }
  });
  it('only accepts a complete permutation and boolean preferences from storage', () => {
    const order = [...DEFAULT_LAYOUT.order];
    order[0] = order[1];
    expect(readLayout({ order })).toEqual(DEFAULT_LAYOUT);
    order[0] = '(emit other)';
    expect(
      readLayout({ order, right: 1, compact: 'false', voice: {} })
    ).toEqual(DEFAULT_LAYOUT);
    expect(readLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(readLayout({ compact: true, right: true })).toEqual({
      ...DEFAULT_LAYOUT,
      compact: true,
      right: true,
    });
  });
});

it('keeps all tools and speech settings independent of saved looks', () => {
  const legacy = [
    'listen',
    'speak',
    'editor',
    'match',
    'face',
    'copy',
    'acoustics',
  ];
  const migrated = readLayout({ order: legacy, compact: true });
  expect(migrated.order).toEqual([
    ...legacy,
    'monitor',
    'instrument',
    'broadcast',
  ]);
  expect(migrated.compact).toBe(true);
  for (const [id, preset] of Object.entries(LAYOUTS)) {
    expect(readLayout({ ...preset, text: 'private', camera: true })).toEqual(
      preset
    );
    expect(readLayout(preset).order.slice().sort()).toEqual(
      [...DEFAULT_LAYOUT.order].sort()
    );
    for (const labels of Object.values(WORKSPACE_LABELS)) {
      expect(Boolean(labels[id] && labels[preset.palette])).toBe(true);
    }
  }
  for (const width of [null, '50', 12, 66, 52.4]) {
    expect(readLayout({ width, palette: '__proto__' })).toEqual(DEFAULT_LAYOUT);
  }
});
