import { describe, expect, it } from 'vitest';
import { gridLayout } from './gridLayout';

describe('gridLayout', () => {
  it('uses two columns on a phone', () => {
    expect(gridLayout(343).columns).toBe(2);
  });

  it('shows at least 10 assets on a 1366×768 laptop', () => {
    const layout = gridLayout(1366 - 2 * 40);
    const visibleHeight = 768 - 64 - 180; // browser chrome, header, title and filters
    const fullRows = Math.floor(visibleHeight / layout.rowHeight);
    const partly = visibleHeight % layout.rowHeight > layout.cardWidth / 2 ? 1 : 0;
    expect(layout.columns * (fullRows + partly)).toBeGreaterThanOrEqual(10);
  });

  it('never makes cards narrower than the minimum', () => {
    for (const width of [320, 600, 768, 1024, 1280, 1920]) {
      const { columns, cardWidth } = gridLayout(width);
      expect(columns).toBeGreaterThanOrEqual(2);
      expect(cardWidth).toBeGreaterThan(140);
    }
  });
});
