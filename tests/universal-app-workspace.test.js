import { describe, it, expect } from 'test-anywhere';
import {
  DEFAULT_LAYOUT,
  movePanel,
  readLayout,
  navigationSource,
  WORKSPACE_LABELS,
} from '../examples/universal-app/src/components/workspace-settings.js';

describe('editable workspace', () => {
  it('moves a panel without losing or duplicating any tool', () => {
    const layout = movePanel(DEFAULT_LAYOUT, 'face', -1);
    expect(layout.order[0]).toBe('face');
    expect(movePanel(layout, 'face', -1)).toBe(layout);
    expect(movePanel(layout, 'face', 1)).toEqual(DEFAULT_LAYOUT);
    for (const labels of Object.values(WORKSPACE_LABELS)) {
      const source = navigationSource(layout, labels);
      expect(
        source.indexOf('(emit face)') < source.indexOf('(emit speak)')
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
