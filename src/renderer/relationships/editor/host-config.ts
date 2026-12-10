/**
 * Builds the directive settings the notes and event editors pass to
 * `relationshipEditorExtensions`. Assembling them here (rather than inline
 * in a hook or component body) keeps the wiring — and its IO — named and
 * testable in isolation from React.
 */
import type { DirectivePlace, HeldTagsQuery, TrackUsageQuery } from './config';
import type { ExternalSetConflictEntry } from '../domain/external-set-conflicts';
import type { RelationshipEditorSettings } from './extensions';
import type { PickerOption } from '../../shared/searchable-picker';
import { resolveTrack, type Ledger, type TrackLibrary } from '../../../shared/relationships';
import { relationshipsData } from '../data';
import { heldTagsByObserver } from '../domain/held-options';
import { trackUsageProximity } from '../domain/track-usage';

export interface HeldTagsDeps {
  library: TrackLibrary;
  /** Every saved ledger, from the editor's ledger snapshot (see `ledger-snapshot.ts`), or `null` until it has loaded. */
  ledgers: () => readonly Ledger[] | null;
  /** Campaign-relative path of the note/event currently open, or null if unsaved. */
  currentPath: () => string | null;
  /** The point in in-game time the directive is declared at: an event's date, or null for a note (undated baseline). */
  at: () => number | null;
}

export type HeldTagsResolver = (q: HeldTagsQuery) => Map<string, string[]> | null;

export interface TrackUsageDeps extends HeldTagsDeps {
  /** Whether this host is a note (undated) or an event. */
  place: DirectivePlace;
}

export type TrackUsageResolver = (q: TrackUsageQuery) => Map<string, number | null> | null;

/**
 * Builds the `heldTags` resolver — a Remove directive's tag and observer
 * blanks both read from the same lookup: the holder's held tags, by
 * observer, at the declaring event's date. Remove is event-only, so this
 * always has a `currentPath` (an unsaved-note query returns an empty map).
 * Synchronous: the saved ledgers come from the snapshot already in memory and
 * the buffer's own directives come with the query, as the editor parsed them,
 * so an edit in the open document changes the answer straight away and the
 * buffer is never parsed again. `null` while the snapshot hasn't
 * loaded. Delegates the fold to `domain/held-options.ts`'s `heldTagsByObserver`.
 */
export function makeHeldTagsResolver(deps: HeldTagsDeps): HeldTagsResolver {
  return ({ trackId, holder, directives, excludeOrdinal }) => {
    const track = resolveTrack(trackId, deps.library);
    if (!track) return new Map();
    const path = deps.currentPath();
    if (!path) return new Map();

    const saved = deps.ledgers();
    if (!saved) return null;
    const ledgers = saved.filter((l) => l.holder === holder);
    return heldTagsByObserver({
      holder,
      track,
      library: deps.library,
      ledgers,
      directives,
      path,
      at: deps.at(),
      excludeOrdinal,
    });
  };
}

/**
 * Builds the `trackUsage` resolver: which notes the track already uses, and
 * how near each use is to the declaring date. Unlike `heldTags` it does not
 * need a saved path — an unsaved buffer still counts the saved ledgers plus
 * the buffer. Synchronous like `heldTags` (`null` while the snapshot hasn't
 * loaded); delegates to `domain/track-usage.ts`.
 */
export function makeTrackUsageResolver(deps: TrackUsageDeps): TrackUsageResolver {
  return ({ trackId, directives, excludeOrdinal }) => {
    const track = resolveTrack(trackId, deps.library);
    if (!track) return new Map();

    const ledgers = deps.ledgers();
    if (!ledgers) return null;
    return trackUsageProximity({
      ledgers,
      library: deps.library,
      trackId: track.id,
      path: deps.currentPath(),
      directives,
      isEvent: deps.place === 'event',
      at: deps.at(),
      excludeOrdinal,
    });
  };
}

export interface RelationshipEditorConfigDeps {
  library: TrackLibrary;
  defaultReason: string;
  onOpenNote?: (id: string) => void;
  /** Whether this host is a note (undated) or an event. Required: every host must say which it is explicitly. */
  place: DirectivePlace;
  noteOptions: () => readonly PickerOption[];
  defaultHolderId: () => string | null;
  currentNoteId: () => string | null;
  heldTags?: HeldTagsResolver;
  trackUsage: TrackUsageResolver;
  /** Every undated Set declared in another saved note (this buffer's own path already excluded). Note editors only. */
  externalSetConflicts?: ExternalSetConflictEntry[];
}

/** Assembles the full directive settings for an editable editor from their pieces. */
export function buildRelationshipEditorConfig(
  deps: RelationshipEditorConfigDeps,
): RelationshipEditorSettings {
  return {
    library: deps.library,
    defaultReason: deps.defaultReason,
    onOpenNote: deps.onOpenNote,
    place: deps.place,
    externalSetConflicts: deps.externalSetConflicts,
    choices: {
      noteOptions: deps.noteOptions,
      defaultHolderId: deps.defaultHolderId,
      currentNoteId: deps.currentNoteId,
      setDefaultHolder: (id) => relationshipsData.setDefault('holder', id),
      createOption: async (trackId, label, mutual) => {
        const result = await relationshipsData.addOption(trackId, { label, mutual });
        return result.ok ? { key: result.option.key } : null;
      },
      heldTags: deps.heldTags,
      trackUsage: deps.trackUsage,
    },
  };
}
