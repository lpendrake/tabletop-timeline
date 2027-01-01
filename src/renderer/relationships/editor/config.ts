/**
 * Every per-editor setting the relationship directive extensions read, held
 * in one facet. Hosts never dispatch settings into the editor: a new value
 * arrives by reconfiguring the extensions (see `extensions.ts`), and each
 * piece that derives from it recomputes when the facet's value changes.
 */
import { Facet, type EditorState } from '@codemirror/state';
import {
  EMPTY_TRACK_LIBRARY,
  noteDefaultReason,
  type ParsedDirective,
  type TrackLibrary,
} from '../../../shared/relationships';
import type { ExternalSetConflictEntry } from '../domain/external-set-conflicts';
import type { DirectivePlace } from '../domain/place-for-path';
import type { PickerOption } from '../../shared/searchable-picker';

export type { DirectivePlace };

/**
 * Which track's usage a holder/observer blank should be sectioned by. Carries
 * the buffer's directives as the editor already parsed them (so the host
 * never parses the buffer again) and the edited directive's ordinal, so the
 * host can exclude that directive's own deltas, direct and mirrored.
 */
export interface TrackUsageQuery {
  trackId: string;
  directives: readonly ParsedDirective[];
  excludeOrdinal: number;
}

/** Which holder a Remove blank's tags are for, with the same buffer context as `TrackUsageQuery`. */
export interface HeldTagsQuery extends TrackUsageQuery {
  holder: string;
}

/** Host data and callbacks the blanks' choices need. */
export interface RelationshipCompletionOptions {
  noteOptions: () => readonly PickerOption[];
  defaultHolderId?: () => string | null;
  currentNoteId?: () => string | null;
  /** Sets the default reputation holder (e.g. from the holder blank's "…and make it the default holder" row). */
  setDefaultHolder?: (id: string) => void | Promise<void>;
  createOption?: (
    trackId: string,
    label: string,
    mutual: boolean,
  ) => Promise<{ key: string } | null>;
  /**
   * The holder's held tags, by observer, at the declaring event's date.
   * Synchronous, so Tab and Enter never wait on it. `null` (the saved
   * ledgers aren't loaded yet) or a missing callback shows every tag/note,
   * unfiltered.
   */
  heldTags?: (q: HeldTagsQuery) => Map<string, string[]> | null;
  /**
   * The notes the track already uses: note id to the absolute distance in
   * seconds to that note's nearest entry on the track, or `null` for a used
   * note with no dated proximity. Ids absent from the map are not used.
   * Synchronous, like `heldTags`. A missing callback or a `null` answer
   * lists every note as not used.
   */
  trackUsage?: (q: TrackUsageQuery) => Map<string, number | null> | null;
}

export interface DirectiveSettings {
  library: TrackLibrary;
  /** Shown in an empty reason blank, and used as the reason when it stays empty. */
  defaultReason: string;
  place: DirectivePlace;
  /**
   * Hides the delete cross and disables caret and blank interaction; Ctrl/Cmd+click
   * still opens notes. The preview builder also omits editing and choices
   * (`directiveEditing`, `directiveCompletions`), so a read-only view has no guard or keymap.
   */
  readOnly: boolean;
  onOpenNote?: (id: string) => void;
  /**
   * Every undated Set declared in another saved note (this buffer's own path
   * excluded — the buffer is the truth for it), to flag a cross-file
   * conflict. Empty for an event, which never conflicts.
   */
  externalSetConflicts: readonly ExternalSetConflictEntry[];
  /** What a blank's list needs (notes, held tags, creating a tag). */
  choices: RelationshipCompletionOptions;
}

export const NO_CHOICES: RelationshipCompletionOptions = { noteOptions: () => [] };

/** Read-only and note-restricted: what an editor reads when no builder supplied settings. */
function defaultSettings(): DirectiveSettings {
  return {
    library: EMPTY_TRACK_LIBRARY,
    defaultReason: noteDefaultReason(),
    place: 'note',
    readOnly: true,
    externalSetConflicts: [],
    choices: NO_CHOICES,
  };
}

export const directiveSettings = Facet.define<DirectiveSettings, DirectiveSettings>({
  combine: (values) => values[0] ?? defaultSettings(),
});

/** True when the directive settings differ between two states (a reconfigure supplied new ones). */
export function settingsChanged(before: EditorState, after: EditorState): boolean {
  return before.facet(directiveSettings) !== after.facet(directiveSettings);
}
