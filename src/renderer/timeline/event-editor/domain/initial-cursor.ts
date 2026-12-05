import type { EditorMode } from '../domain';

/**
 * Resolves the caret offset the editor should open at: the end of the body
 * (bodyLength) unless an explicit cursor was supplied (e.g. immediately after
 * creating an event).
 */
export function resolveInitialCursor(mode: EditorMode, bodyLength: number): number {
  return mode.initialCursor ?? bodyLength;
}
