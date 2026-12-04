import { describe, it, expect } from 'vitest';
import { computeCaretPlacement } from '../caret-position';
import type { Rect } from '../submenu-position';

const VIEWPORT = { width: 800, height: 600 };

function rect(overrides: Partial<Rect> = {}): Rect {
  return {
    top: 100,
    left: 50,
    right: 150,
    bottom: 120,
    width: 100,
    height: 20,
    ...overrides,
  };
}

describe('computeCaretPlacement', () => {
  it('prefers below when it fits', () => {
    const placement = computeCaretPlacement(rect(), { width: 200, height: 150 }, VIEWPORT, 'below');
    expect(placement.side).toBe('below');
    expect(placement.top).toBe(122); // lineRect.bottom (120) + GAP (2)
    expect(placement.bottom).toBeUndefined();
  });

  it('flips above when below does not fit', () => {
    const line = rect({ top: 550, bottom: 570 });
    const placement = computeCaretPlacement(line, { width: 200, height: 100 }, VIEWPORT, 'below');
    expect(placement.side).toBe('above');
    expect(placement.bottom).toBe(52); // viewport.height (600) - lineRect.top (550) + GAP (2)
    expect(placement.top).toBeUndefined();
  });

  it('prefers above when asked and it fits', () => {
    const line = rect({ top: 300, bottom: 320 });
    const placement = computeCaretPlacement(line, { width: 200, height: 100 }, VIEWPORT, 'above');
    expect(placement.side).toBe('above');
    expect(placement.bottom).toBe(302); // 600 - 300 + 2
    expect(placement.top).toBeUndefined();
  });

  it('flips below when above does not fit (prefer above)', () => {
    const line = rect({ top: 15, bottom: 35 });
    const placement = computeCaretPlacement(line, { width: 200, height: 100 }, VIEWPORT, 'above');
    expect(placement.side).toBe('below');
    expect(placement.top).toBe(37); // lineRect.bottom (35) + GAP (2)
    expect(placement.bottom).toBeUndefined();
  });

  it('when neither side fits, the popup opens below the line on the side with more room and is capped to that space', () => {
    const line = rect({ top: 100, bottom: 120 });
    const popupSize = { width: 200, height: 600 };
    for (const prefer of ['below', 'above'] as const) {
      const placement = computeCaretPlacement(line, popupSize, VIEWPORT, prefer);
      expect(placement.side).toBe('below');
      expect(placement.top).toBe(122); // lineRect.bottom + GAP, not clamped
      expect(placement.bottom).toBeUndefined();
      expect(placement.maxHeight).toBe(470); // 600 - 8 - 122
    }
  });

  it('when neither side fits and there is more room above, the popup opens above the line and is capped to that space', () => {
    const line = rect({ top: 300, bottom: 320 });
    const popupSize = { width: 200, height: 600 };
    for (const prefer of ['below', 'above'] as const) {
      const placement = computeCaretPlacement(line, popupSize, VIEWPORT, prefer);
      expect(placement.side).toBe('above');
      expect(placement.bottom).toBe(302); // 600 - 300 + GAP, not clamped
      expect(placement.top).toBeUndefined();
      expect(placement.maxHeight).toBe(290); // 300 - 2 - 8
    }
  });

  it('the popup never overlaps the caret line', () => {
    const popupSize = { width: 200, height: 900 };
    for (const lineTop of [0, 50, 100, 290, 300, 310, 500, 580]) {
      const line = rect({ top: lineTop, bottom: lineTop + 20 });
      for (const prefer of ['below', 'above'] as const) {
        const p = computeCaretPlacement(line, popupSize, VIEWPORT, prefer);
        if (p.side === 'below') {
          expect(p.top as number).toBeGreaterThanOrEqual(line.bottom);
        } else {
          // Panel's bottom edge sits at viewport.height - bottom, at or above the line top.
          expect(VIEWPORT.height - (p.bottom as number)).toBeLessThanOrEqual(line.top);
        }
      }
    }
  });

  it('side does not depend on later height growth', () => {
    const line = rect({ top: 400, bottom: 420 });
    const small = computeCaretPlacement(line, { width: 200, height: 100 }, VIEWPORT, 'above');
    const grown = computeCaretPlacement(line, { width: 200, height: 300 }, VIEWPORT, 'above');

    expect(small.side).toBe('above');
    expect(grown.side).toBe('above');
    // The bottom anchor is independent of popup height once 'above' is chosen and fits.
    expect(small.bottom).toBe(grown.bottom);
    expect(small.bottom).toBe(202); // 600 - 400 + 2
  });

  it('clamps left to edge margin', () => {
    const nearRight = rect({ left: 790 });
    const rightPlacement = computeCaretPlacement(
      nearRight,
      { width: 200, height: 100 },
      VIEWPORT,
      'below',
    );
    expect(rightPlacement.left).toBe(592); // 800 - 200 - 8

    const nearLeft = rect({ left: -50 });
    const leftPlacement = computeCaretPlacement(
      nearLeft,
      { width: 50, height: 100 },
      VIEWPORT,
      'below',
    );
    expect(leftPlacement.left).toBe(8);
  });
});
