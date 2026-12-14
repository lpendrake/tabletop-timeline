/** Pure index math for reorderable settings lists. */

import type { DropPosition } from '../../../relationships/domain/view-order';

/** A copy of `list` with the item at `from` moved to index `to` (clamped to the list); an invalid `from` returns a plain copy. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const result = [...list];
  if (from < 0 || from >= result.length) return result;
  const target = Math.max(0, Math.min(result.length - 1, to));
  const [item] = result.splice(from, 1);
  result.splice(target, 0, item);
  return result;
}

/** The index the dragged row ends up at when dropped before/after the row at `overIndex`. */
export function dropIndex(from: number, overIndex: number, position: DropPosition): number {
  const slot = position === 'before' ? overIndex : overIndex + 1;
  return from < slot ? slot - 1 : slot;
}

/** Parses a drag payload into a row index, or null when it is not one. */
export function parseDragIndex(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  return Number(raw);
}
