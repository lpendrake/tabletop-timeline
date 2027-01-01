import type { EntityIndexEntry } from '../../../../types/global';
import { resolveEntityLabel } from '../../../relationships/domain/entity-picker-options';

/** A default note's display label, or null when unset. */
export function defaultNoteLabel(
  entityIndex: readonly EntityIndexEntry[],
  noteId: string | null,
): string | null {
  if (!noteId) return null;
  return resolveEntityLabel(noteId, new Map(), entityIndex);
}
