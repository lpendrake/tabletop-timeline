/**
 * One shared per-file derivation of relationship deltas from `{{track.action
 * …}}` directives: parses a file's body, interprets each directive against a
 * track library, and folds in mirrors for `mutual` categorical options.
 *
 * Pure — no IO, no Electron, no store state. `RelationshipsStore.applyFile`
 * wires this into its cross-file concerns (reverse indexes, known-note
 * bookkeeping, the more-than-one-undated-Set check); the renderer's Remove
 * picker uses it directly to know what a file currently contributes.
 */

import { TrackLibrary } from './registry.js';
import { RelationshipDelta } from './model.js';
import { deletedTrackNameIn, resolveTrack } from './registry.js';
import { interpretDirective, noteIdOf, parseDirectives, roleValue } from './directives/index.js';
import type { ParsedDirective } from './directives/index.js';
import type { InvalidDirectiveEntry } from './ipc-types.js';
import { t } from '../i18n/index.js';

const KEY_SEP = '::';

/** Builds a ledger's identity key from its (holder, observer, track) triple. */
export function ledgerKey(holder: string, observer: string, track: string): string {
  return `${holder}${KEY_SEP}${observer}${KEY_SEP}${track}`;
}

export interface LedgerKeyTriple {
  holder: string;
  observer: string;
  track: string;
}

/** Inverse of `ledgerKey`. */
export function splitLedgerKey(key: string): LedgerKeyTriple {
  const [holder, observer, track] = key.split(KEY_SEP);
  return { holder, observer, track };
}

/** One file's directive-bearing content, as handed to `deltasForFile`. */
export interface FileToInterpret {
  /** Campaign-relative path with forward slashes, e.g. "timeline/battle-of-dawn.md". */
  path: string;
  /** The markdown body directives are parsed from. */
  source: string;
  isEvent: boolean;
  /** For an event: its epochSeconds, or null/undefined when the event has no date. Ignored for notes. */
  epochSeconds?: number | null;
}

export interface DeriveFileDeltasContext {
  library: TrackLibrary;
  isKnownNote?: (id: string) => boolean;
}

export interface FileDeltas {
  /** Every directive this file's body parsed to, well-formed or not (for display/round-trip). */
  directives: ParsedDirective[];
  /** Deltas this file contributes, keyed by ledgerKey — direct and mirrored, mirrored flagged via `delta.mirrored`. */
  ledgers: Map<string, RelationshipDelta[]>;
  /** Raw parse errors and interpreted-invalid directives, in document order. */
  invalid: InvalidDirectiveEntry[];
  /** Every note id referenced by a holder/observer role, valid or not — used to know when to re-derive a file. */
  referencedNoteIds: Set<string>;
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const arr = map.get(key);
  if (arr) arr.push(value);
  else map.set(key, [value]);
}

/**
 * Parses and interprets one file's directives: the deltas (direct and
 * mirrored) it contributes, its invalid entries, and the note ids its
 * directives reference. Bodies are truth — this recomputes from source every
 * call rather than patching prior state.
 */
export function deltasForFile(file: FileToInterpret, ctx: DeriveFileDeltasContext): FileDeltas {
  const { directives, errors } = parseDirectives(file.source);
  const parseErrors: InvalidDirectiveEntry[] = errors.map((e) => ({
    path: file.path,
    from: e.from,
    to: e.to,
    messages: [e.message],
  }));
  const derived = deltasForDirectives(directives, file, ctx);
  return { directives, ...derived, invalid: [...parseErrors, ...derived.invalid] };
}

/**
 * `deltasForFile` for directives already parsed from the file's body (an
 * editor that keeps its buffer parsed), so the body isn't parsed again.
 * `invalid` holds only the interpreted-invalid directives; parse errors
 * aren't known here.
 */
export function deltasForDirectives(
  directives: readonly ParsedDirective[],
  file: Omit<FileToInterpret, 'source'>,
  ctx: DeriveFileDeltasContext,
): Omit<FileDeltas, 'directives'> {
  const { path, isEvent, epochSeconds } = file;
  const { library, isKnownNote } = ctx;
  const invalid: InvalidDirectiveEntry[] = [];

  const ledgers = new Map<string, RelationshipDelta[]>();
  const referencedNoteIds = new Set<string>();
  const noDate = isEvent && (epochSeconds === null || epochSeconds === undefined);

  for (const d of directives) {
    // Track every note referenced by a holder/observer role — regardless of
    // whether the directive is otherwise valid — so a later change to that
    // note's known-ness (created/deleted) knows to re-derive this file.
    for (const role of ['holder', 'observer'] as const) {
      const raw = roleValue(d, role);
      if (raw === undefined) continue;
      const noteId = noteIdOf(raw);
      if (noteId !== null) referencedNoteIds.add(noteId);
    }

    const at = isEvent ? (epochSeconds as number) : null;
    const interpreted = interpretDirective(d, {
      resolveTrack: (id) => resolveTrack(id, library),
      deletedTrackName: deletedTrackNameIn(library),
      isKnownNote,
      // Notes have no order — Change/Shift/Remove are event-only. See
      // src/shared/relationships/AGENTS.md.
      undated: !isEvent,
    });

    // An unfinished draft is never reported outside the editor — not even in an undated event.
    if (interpreted.status === 'unfinished') continue;

    if (noDate) {
      invalid.push({
        path,
        ordinal: d.ordinal,
        trackId: d.trackId,
        from: d.from,
        to: d.to,
        messages: [t('relationships:directive.eventHasNoDate')],
      });
      continue;
    }

    if (interpreted.status === 'invalid') {
      invalid.push({
        path,
        ordinal: d.ordinal,
        trackId: d.trackId,
        from: d.from,
        to: d.to,
        messages: interpreted.problems.map((p) => p.message),
      });
      continue;
    }

    const { holder, observer, trackId, op, reason } = interpreted;
    const delta: RelationshipDelta = { ...op, at, declaredIn: { path, ordinal: d.ordinal } };
    if (reason) delta.reason = reason;
    const key = ledgerKey(holder, observer, trackId);
    pushTo(ledgers, key, delta);

    const track = resolveTrack(trackId, library);
    if (track && track.kind === 'categorical' && (op.op === 'add' || op.op === 'remove')) {
      const optSpec = track.optionFor(op.key);
      if (optSpec?.mutual) {
        const mirrorKey = ledgerKey(observer, holder, trackId);
        const mirrorDelta: RelationshipDelta = {
          ...op,
          at,
          declaredIn: { path, ordinal: d.ordinal },
          mirrored: true,
        };
        if (reason) mirrorDelta.reason = reason;
        pushTo(ledgers, mirrorKey, mirrorDelta);
      }
    }
  }

  return { ledgers, invalid, referencedNoteIds };
}
