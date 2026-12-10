import { effectiveTitle, type EditorBuffer } from './domain';
import { noteDefaultReason } from '../../../shared/relationships';

/**
 * The default `reason` relationship directives show and fall back to for
 * directives inserted in the event editor: the event's current effective
 * title (its body H1, falling back to the title field), so it follows
 * renames as the user types — never a stale snapshot from when the event
 * was opened.
 */
export function eventRelationshipDefaultReason(buf: EditorBuffer): string {
  return effectiveTitle(buf) || noteDefaultReason();
}
