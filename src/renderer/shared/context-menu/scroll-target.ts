/** The class `context-menu.tsx` puts on the row the keyboard is pointing at. */
const HIGHLIGHTED_ROW = '.context-menu-item--highlighted';

/** Scrolls the panel's highlighted row into view, moving the list as little as needed. */
export function scrollHighlightedRowIntoView(panel: HTMLElement | null): void {
  panel?.querySelector(HIGHLIGHTED_ROW)?.scrollIntoView({ block: 'nearest' });
}
