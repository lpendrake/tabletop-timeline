import type { CSSProperties } from 'react';
import type { CaretPlacement } from './caret-position';

/**
 * Fixed-position style for a popup placed by `computeCaretPlacement`.
 * `border-box` makes `maxHeight` the panel's full height, border and padding
 * included, so a capped panel really stops at the viewport margin.
 */
export function placementStyle(placement: CaretPlacement): CSSProperties {
  return {
    left: placement.left,
    top: placement.top,
    bottom: placement.bottom,
    maxHeight: placement.maxHeight,
    boxSizing: 'border-box',
  };
}

/**
 * Style for the item list of a menu opened with `maxVisibleRows`: capped at
 * that many rows (the row height is `--context-menu-row-height`, set in
 * `context-menu.css`), scrolling the rest.
 */
export function listCapStyle(maxVisibleRows: number): CSSProperties {
  return { maxHeight: `calc(var(--context-menu-row-height) * ${maxVisibleRows})` };
}
