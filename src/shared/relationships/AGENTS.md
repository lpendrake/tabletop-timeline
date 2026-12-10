# `src/shared/relationships/` — Relationship Tracks

Pure, IO-free, framework-free TypeScript. Defines track kinds (PF2E Reputation, Attitude,
Relationship tags), validates their action templates, compiles a `TrackSpec` into a
`ResolvedTrack`, and folds a ledger's deltas into the current value as of a point in in-game
time. Directives are parsed elsewhere; this module never reads a note or event body.

## Read first

1. `spec.ts` — authoring types (`TrackSpec` and friends). Plain data only.
2. `model.ts` — `RelationshipDelta`, `Ledger`, `TrackValue`. Also plain data.
3. `resolve.ts` — compiles a spec into `ResolvedTrack`, the only shape consumers should use.
4. `current-value.ts` — `currentValue`/`computeValue`, the folding engine.
5. `registry.ts` — `resolveTrack(id, library)`, the single lookup entry-point.
6. `directives/parse.ts` — the directive parser. `directives/interpret.ts` resolves a parsed
   directive against a track library; `directives/readable.ts` builds its display sentence.

## Invariants

- **Bodies are truth; the index is a cache.** Deltas live in note/event markdown; nothing here
  persists a value. `currentValue` recomputes from the full delta list every call —
  recomputation is total, never incremental.
- **Notes have no order; events do.** A note may only Set (numeric/ordinal) or Add (tags) —
  Change/Shift (`adjust`) and Remove need a point in time, so they're event-only. Categorical
  tracks have no Set action at all (Add/Remove are how a categorical value changes). Enforced by
  `InterpretContext.undated` in `interpret.ts`, which rejects a disallowed action with problem
  code `'not-allowed-in-note'`.
- **`at` is derived**, from the declaring event's in-game date — never written directly, and
  `null` means undated (declared on a note rather than an event).
- **Mirrors are derived, never written.** A `mutual` categorical option produces a matching
  delta on the paired (observer, holder) ledger elsewhere; this module only marks
  `delta.mirrored` for display, it does not create mirror deltas.
- **Holder has the value, observer holds the view**: `(holder, observer)` and
  `(observer, holder)` are separate ledgers on the same track; they are not automatically
  symmetric except via an explicit mirror.
- **Keys are immutable.** `ActionSpec.key`, `BandSpec.key`, `RungSpec.key`, `OptionSpec.key` are
  identity, not display text — never rename a key to "fix" a label; add a new key instead.
- **Tags are always multi-valued and user-definable.** A categorical option is an arbitrary
  user-typed string; there is no single-select or "locked" track.
- Categorical `format()` on an empty selection returns `''`.
- **Deleted tracks leave a tombstone** (`TrackLibrary.deleted`) so their directives read "was deleted" (`deleted-track`), not "not found". Tombstoned ids are never reused (`takenTrackIds`).
- `interpretDirective` checks every filled blank even when others are still empty: an `'unfinished'`
  result carries `problems` for the filled ones, so an editor can flag a typo straight away. Only
  `'ok'` directives produce deltas; unfinished ones are still skipped by `deltasForFile`.

## Messages

- Problem, conflict and readable-text messages call the shared `t` (`src/shared/i18n`) when they are built, so they read the current language at call time. They run in both main and the renderer. The language only changes on the campaign manager screen, when no campaign data exists, so a message built in main is never stale.
- A problem's `code` is what logic depends on; never branch on `message`.
- Built-in track specs (`system/**`), their names and labels, and the templates `serialiseTemplate` writes into notes are data and stay English. Only the wording around values is translated.
- Translated text may be cached (`useMemo` in `use-relationships.ts`'s holder picker, `TagHistory`) or computed in main: the language can only change on the campaign manager screen, when no campaign is open, so it is never stale.
- `i18n` is a plain module with no react, electron or fs imports, so the purity test still holds.

## Don't

- No IO, no React, no Electron imports anywhere in this directory (enforced by a test).
- Don't store computed values — only deltas are ever persisted; everything else is derived.
- Don't add a `default` branch to the `DeltaOp`/op `switch` in `current-value.ts` — the missing
  default is what makes TypeScript catch an unhandled op kind at compile time.
- Consumers use `ResolvedTrack` (via `resolveTrack`/`listTracks`), never a raw `TrackSpec`, outside `resolve.ts`, `registry.ts` and the settings editor, which saves and deletes tracks through `library-edit.ts`.
