# Relationships view

The Relationships view shows relationship values derived from directives, one tab per track; read-only.

## Tab architecture

`views/relationships/relationships-view.tsx` builds the toolbar and passes it to the active tab's layout, which places it. The view also composes:

- `components/top-bar.tsx` — tabs, as-of date, problems badge

The toolbar (`components/toolbar.tsx`) holds the Holder/Toward picker built on `shared/searchable-picker`, scoped search, and sort buttons. The sort buttons serve ordinal tabs only; numeric tabs sort by clicking column titles (below) and categorical tabs have no sort control. The holder picker is hidden on categorical tabs, which show every holder. The numeric tab places the toolbar in its sticky header; the placeholder layout renders it above the body.

State comes from `hooks/use-relationships.ts`, which only wires pure `domain/` functions to React.

## Layout by kind

- Numeric tabs: `components/numeric-tab/` — a sticky header (the toolbar slot plus column titles and axis labels), one row per relationship, and a plot on an axis shared by every row of the tab
  - Expanded rows show their change history inline below them (`numeric-history.tsx`, model from `domain/numeric-history.ts`): no inner scroll, the view scrolls past it. One collapsible group per in-game year (defaults and search-opened years in `domain/history-years.ts`), each with a summary line, then entries on their own grid (date, reason, amount, running total; the reason is the link to its event or note). Its plot uses the rows' `.rel-num-plot > .rel-num-layer` and `PlotBackground`, so bands line up, with a segment and dot per year and per entry. Hovers share one portal tooltip (`PlotTooltipPortal`); a reason's tooltip wraps its text
  - Info-panel columns, left to right: drag handle, Entries (the boxed `▸ n` expand toggle), Last change, Standing with, Band (only with bands), Value; then the plot. Header and row cells both come from `visibleColumns` in `domain/numeric-columns.ts` and share the grid set from `columnTemplate` as `--rel-num-template`
  - Sorting: each column title is a button calling `sortByColumn` (`hooks/use-relationships.ts`); `RowSort` and `columnSortOf` in `domain/sort.ts` give the active column and direction. Clicks cycle natural direction, flipped, then back to My order, the only sort that shows drag handles
  - Resizing: a grip on each title's right edge (drag, double-click to reset, Left/Right ±8px) wired by `hooks/use-column-resize.ts`. Widths and limits live in `domain/numeric-columns.ts`; `hooks/use-column-widths.ts` remembers them per campaign. The panel is as wide as its columns and the plot takes the rest
  - Every second row of a group is striped across panel and plot, its expanded line included (the stripe is on the row wrapper); bands behind the plot are tinted with their own colour (`color-mix` of theme vars, no new tokens)
  - The axis labels and each row's plot draw into a `.rel-num-layer`, inset by `--rel-inner-pad` on both sides so a dot or label at either end of the range stays inside and nothing overhangs `.rel-view`; a band, line or dot position is a fraction of that inset box
- Categorical tab: `components/categorical-tab/` — one table, columns Holder | Tag | → / ⇄ | Observer | Reason, so every row reads holder · tag · observer. The Group by switch (Holder | Tag) sets the sections: by holder (A–Z) or by tag (spec order); the table is never reorderable and has no sort control. Model from `domain/categorical.ts`
  - A section row is a fold button with the holder's name or the tag chip and the row count. A result row is a grid `div` (it holds links): the chevron button is the keyboard toggle, and a click anywhere on the row except its name links toggles its history
  - One row is open at a time, with its history inline below it (`tag-history.tsx`, model from `domain/categorical-history.ts`, computed for the open row only). Fold and open state are component state, not persisted; the open row closes when the grouping or the query changes, and stays closed when it changes back
- Ordinal tabs: `components/placeholder-tab-body.tsx` is temporary and serves only these until #276 adds `components/ordinal-tab/`; it will then be removed
- `relationships-view.tsx` picks the layout from the active track's `kind`

Shared building blocks every tab layout reuses, instead of re-implementing:

- `components/row-controls.tsx` — drag handle, drop-target props, row move menu, Enter/Space activation
- `components/group-header.tsx` — collapsible holder header with its own reorder
- `components/tab-notices.tsx` — empty-state and nothing-matches notice, track problems list
- `hooks/use-row-drag.ts` (`useRowReorder`) — drag-and-drop reorder for a row or group
- `hooks/use-plot-tooltip.ts` — tooltip positioning for plot mouseovers
- `hooks/use-disabled-tracks.ts` — ids of tracks the open campaign turned off (reloads per campaign); called once in `app.tsx` and shared via `RelationshipDisabledTracksProvider` in `library-context.tsx`
- `src/renderer/shared/tooltip-position.ts` — tooltip placement

The view is full-bleed: `.rel-view` has no padding, and the top bar's tabs, the toolbar, rows and notices keep `--rel-inner-pad` (set on `.rel-view`) from the window edge. Tab bodies own the space below the last row, so track problems add none of their own.

## Files to read first, in order

1. `domain/view-rows.ts`
2. `domain/search.ts`
3. `domain/view-order.ts`
4. `hooks/use-relationships.ts`
5. `domain/scale-colour.ts`
6. `domain/plot-scale.ts`
7. `domain/numeric-rows.ts`

## Rules

- No logic in hooks/components — search tokenising and matching, highlight ranges, sort comparators, tab derivation, picker grouping, scale colour are pure `domain/` functions with tests
- Colours from the theme ramp by position (`scaleNegative/Neutral/Positive`, accent gold when the initial is at the bottom) — specs store no colours, no hex
- Persistence split: selected tab, holder and numeric column widths in localStorage keyed by campaign (`view-state-persistence.ts`), order/expanded/collapsed in `relationships/view-order.json` keyed by track + holder (`rp01:<holderId>`, `rp01:*`), sparse and advisory (unlisted rows append alphabetically, stale entries ignored and kept)
- History steps computed only for expanded or search-opened rows
- Titles from the relationship index's path → title map
- Problems badge counts only invalid directives (unfinished drafts never reported)
- Names open the entity note on plain click, with hover peek
- Keyboard: tablist Left/Right, Escape closes pickers/popovers and returns focus, Enter/Space expands rows
- The view never edits values

## Editor integration

Files in `editor/` (see `editor/AGENTS.md`) and `hooks/use-relationship-editor-config.ts` belong to directive editing, not this view. Directives plug into the generic markdown editor from outside: `editor/extensions.ts`'s `relationshipEditorExtensions` / `relationshipPreviewExtensions` build the `liveExtensions` a host passes to `MarkdownEditor` / `MarkdownPreview`, and the markdown editor never imports this module. The held-tags and track-usage completions are fed by the `heldTags` and `trackUsage` resolvers in `editor/host-config.ts`, whose pure folds live in `domain/held-options.ts` and `domain/track-usage.ts`. Both resolvers are synchronous: they combine the saved ledgers, held in memory by one `editor/ledger-snapshot.ts` snapshot per editor (loaded on mount, reloaded when the relationship index changes), with the open buffer's own directives, so a blank's list never waits on IPC.
