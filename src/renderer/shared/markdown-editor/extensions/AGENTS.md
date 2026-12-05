# Extensions — Wiki Links

This directory contains CodeMirror 6 extensions for the shared markdown editor. This file documents the wiki-link subsystem specifically. See the parent `AGENTS.md` for the broader editor contract.

## Wiki link syntax

Two formats are supported:

| Format          | When to use                                                      |
| --------------- | ---------------------------------------------------------------- |
| `[[id]]`        | Let the display label be resolved from the entity index.         |
| `[[label\|id]]` | Override the display label locally. The local label always wins. |

The `id` is a short alphanumeric entity key (e.g. `abc1`). IDs are trimmed of surrounding whitespace; an empty `id` after trimming causes the token to be silently skipped.

## Parsing — `findWikiLinksInLine`

`findWikiLinksInLine(text, lineStart)` scans a single line of text and returns every `ParsedWikiLink` found:

```ts
interface ParsedWikiLink {
  from: number; // absolute doc position of the opening [[
  to: number; // absolute doc position just after the closing ]]
  id: string; // trimmed entity id
  label: string | null; // trimmed local label, or null when format is [[id]]
  labelFrom: number | null;
  labelTo: number | null;
}
```

The scanner is a simple index-based loop — no regex — finding `[[` then the nearest `]]`, splitting on the first `|` inside the body. All positions are offset by `lineStart` so callers can work in doc coordinates directly.

## Decoration lifecycle — split rendering

Every wiki link is rendered as **two pieces shown side by side, always**, regardless of cursor position or selection:

- The **raw source** (`[[id]]` or `[[label|id]]`) stays real, editable, cursor-navigable document text. It is never swapped out — `buildDecorations` only wraps it in a `Decoration.mark({ class: 'cm-wiki-link-raw' })` (muted styling), which does not remove or replace any text.
- The **rendered display name** is shown immediately after it as a `Decoration.widget` (`WikiLinkWidget`), added as a **zero-length inserted** decoration at `link.to` (`builder.add(link.to, link.to, Decoration.widget({ widget, side: 1 }))`). Because an inserted widget occupies no document position, the cursor can never land inside it and it is inherently atomic — selection/arrow-key navigation treats it as a single unit without any special-casing. **`Decoration.replace` is not used for wiki links.**

`wikiLinks(config)` returns an `Extension` bundle. The core is a `StateField<DecorationSet>` that calls `buildDecorations(state, config)` whenever:

- the document changes (`transaction.docChanged`)
- a `setKnownIds` or `setEntityLabels` effect arrives

Selection changes do **not** trigger a rebuild — rendering no longer depends on cursor position, which is what eliminates the reflow/"jump" that used to happen when the raw source and rendered name (different widths) swapped in and out on every click.

### Widget rendering — `WikiLinkWidget`

For every link, `buildDecorations` adds a `WikiLinkWidget` immediately after the raw mark. The widget renders a `<span>` with:

- `class="cm-note-link"` (or `cm-note-link cm-note-link-broken` for a missing entity)
- `data-note-id="{id}"` — used by peek and click handlers
- `textContent` set via the **label resolution chain**:
  1. Local label from `[[label|id]]` if present
  2. Lookup in `entityLabelMapField` by id
  3. Raw id as fallback

A **plain left-click** (no modifier required) on the `.cm-note-link` span navigates to the entity via `config.onOpen(id)` — see "Keyboard bindings" below. A click on the raw text (not `.cm-note-link`) is not intercepted and places the cursor normally, since the raw text is ordinary document content.

## StateFields

### `knownIdsField` — broken-link detection

Holds a `Set<string>` of all entity ids that currently exist. A link is marked broken when `knownIds.has(link.id)` is false **and** the set is non-empty. An empty set means "index not loaded yet — don't highlight anything as broken."

Dispatch a `setKnownIds` effect to update it without rebuilding the editor:

```ts
view.dispatch({ effects: setKnownIds.of(new Set(['abc1', 'def2'])) });
```

### `entityLabelMapField` — label resolution

Holds a `Map<string, string>` mapping entity id → display label. Used by `WikiLinkWidget` when no local label override is present.

Dispatch a `setEntityLabels` effect to push a new map:

```ts
view.dispatch({ effects: setEntityLabels.of(new Map([['abc1', 'Alice the Wizard']])) });
```

Both StateFields replace their entire value on each matching effect — they do not merge.

## Completions — `wikiLinkCompletions`

Activated when `config.suggest` is provided. Registered on the shared `completionSources` facet (see `editor-completions.ts`), not its own `autocompletion({ override })`, so it can coexist with completion sources a host adds through `liveExtensions`. Matches `WIKI_LINK_QUERY_RE` (`/\[\[[^\]\n|]*$/`) at the cursor, so only an open `[[query` triggers the completion menu; an `@` in the text has no effect.

Flow:

1. The raw query is the matched text after the `[[`.
2. `config.suggest(query)` is called (async); returns `WikiLinkSuggestion[]`.
3. Each suggestion's `apply` callback calls `buildWikiLinkInsert(s, replaceFrom, replaceTo, nextTwo)` with the range starting at the `[[`; the helper takes the replace range directly so a caller can also insert at a bare caret. It:
   - For normal entities: inserts `[[id]]` (label-free format), absorbing a trailing `]]` if already present.
   - For image assets (`suggestion.assetPath` set): inserts `![label](notes-asset://current/{assetPath})` instead.

`config.suggest` is implemented in `src/renderer/shared/suggest-links.ts` (`suggestLinks`) which filters `EntityIndexEntry[]` by title or id substring match.

## Keyboard bindings

`wikiLinkEditKeymap` (highest precedence):

- **Backspace** at the closing `]]` of a label-free `[[id]]` link: moves cursor to just after `[[` instead of deleting, preventing accidental destruction of the whole token.
- **Ctrl-Enter** (or Cmd-Enter): opens the link under the cursor via `config.onOpen(id)`.

**A plain left-click** on a rendered `.cm-note-link` span calls `config.onOpen(id)` (no Cmd/Ctrl modifier needed — see "Decoration lifecycle" above). `makeWikiLinkPointerGuard` passes `{ anyLeftClick: true }` to `makePointerGuard('.cm-note-link', …)` so the pointerdown on the widget is swallowed in the capture phase (preventing CM6 from attempting to place a cursor there) before the click handler runs. This is a wiki-link-specific option on the shared `makePointerGuard` helper — `markdown-link-click.ts` also passes it for its `.cm-md-link` guard, but only in read-only editors; editable editors keep the default Cmd/Ctrl-only gating.

## Markdown links

`markdown-link-click.ts` opens `[label](url)` links (`linkAtPos` finds the link and its URL, ignoring the inner Link of a wiki link and stripping `<>` around the URL). In editable editors only Ctrl/Cmd+click opens a link (web links externally, relative ones internally). In read-only editors a plain click opens web links only (`opensOnPlainClick`); Ctrl/Cmd+click still opens relative links. The read-only pointer guard also swallows plain pointerdown on relative links, so they cannot place a cursor or start a selection — the same trade-off as wiki links.

`markdown-link-tooltip.ts` shows a hover tooltip above the link with its full URL and a hint derived from `opensOnPlainClick` ("Click to open" or "Ctrl+click to open", "⌘+click" on macOS), so the hint always matches what a plain click does.

## Peek integration

Peek integrates at the DOM level — it does not depend on CodeMirror APIs.

`src/renderer/peek/stack.ts` listens to `document` `mouseover`/`mouseout` events. When the hovered element is a `.cm-note-link` span, it reads `dataset.noteId` and calls `resolvePeekTarget(noteId, '', entityIndex)` from `src/renderer/peek/resolve.ts`. If a target is found, a peek window is scheduled to open after 150 ms (cancelled on mouse-out after 250 ms).

The notes editor wires this up via `makePeekWikiLinksConfig()` in `editor-bindings.ts`, which supplies `onHover` → `openFromWikiLink` and `onHoverEnd` → `closeFromWikiLink` as `WikiLinksConfig` callbacks. These callbacks are the bridge between CodeMirror's `mouseover`/`mouseout` handlers (inside `makeWikiLinkPointerGuard`) and the peek stack.

`resolvePeekTarget` accepts a bare id (no slashes, no protocol, no `.md` extension) and looks it up in the entity index, returning `{ path }` or `null` for unresolvable or asset entries.

## Key files

| File                                            | Role                                                                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `extensions/wiki-link-insert.ts`                | Leaf module: `WikiLinkSuggestion` type and pure `buildWikiLinkInsert` (shared by completion and the `@` menu)                                                      |
| `extensions/wiki-links.ts`                      | Parser, `WikiLinkWidget`, StateFields (`knownIdsField`, `entityLabelMapField`), StateEffects (`setKnownIds`, `setEntityLabels`), completions, click/hover handlers |
| `extensions/__tests__/wiki-link-insert.test.ts` | Unit tests for `buildWikiLinkInsert`                                                                                                                               |
| `extensions/__tests__/wiki-links.test.ts`       | Unit tests for parsing, decoration modes, label resolution, completion insertion, hover callbacks                                                                  |
| `src/renderer/shared/suggest-links.ts`          | `suggestLinks(entityIndex, query)` — pure filter used as `config.suggest`                                                                                          |
| `src/renderer/notes/editor-bindings.ts`         | `makePeekWikiLinksConfig()` — wires `onHover`/`onHoverEnd` to peek stack; `makeDropLinkConfig()` — generates `[[label                                              | id]]` inserts on sidebar drag-drop |
| `src/renderer/peek/resolve.ts`                  | `resolvePeekTarget(href, baseDir, entityIndex)` — resolves a wiki-link id or plain href to a peekable file path                                                    |
| `src/renderer/peek/stack.ts`                    | Peek open/close scheduling; `openFromWikiLink` / `closeFromWikiLink` consumed by `WikiLinksConfig`                                                                 |

## Common pitfalls

- **`knownIds` empty ≠ all links valid.** Pass `undefined` (causes `wikiLinks.knownIds` to not dispatch `setKnownIds`) while the index is loading, not an empty `Set`. An empty `Set` suppresses broken-link highlighting entirely.
- **Do not read entity labels from within the extension itself.** Labels flow in via `setEntityLabels` — the extension never imports from notes or the entity index directly.
- **The completion always inserts `[[id]]`, not `[[label|id]]`.** Label resolution happens at render time via the StateField, so storing the label in the doc is unnecessary.
- **Decorations do not rebuild on selection change.** Rendering is split (raw text + widget always both shown), so there is nothing selection-dependent left to toggle. Don't reintroduce a `transaction.selection` check into the StateField update guard — it would just cause unnecessary rebuilds.
- **Never use `Decoration.replace` for a wiki link's `[[…]]` range.** That was the old atomic-swap approach and is what caused the reflow "jump" this design replaced. The raw range only ever gets a `Decoration.mark`; the rendered name is a separate zero-length `Decoration.widget` inserted at `link.to`.

## Embedded host syntax

Wiki links and the `/` menu stay out of text a host declares through the `embeddedRanges` facet (`embedded-ranges.ts`; see the parent `AGENTS.md`). The one current host syntax, relationship directives, is documented in `src/renderer/relationships/editor/AGENTS.md`.

## at-link-menu.ts

`atLinkInputHandler(suggest)` holds back a typed `@` when `isCaretMenuTrigger` (shared with the `/` menu in `editor-context-menu.ts`) holds, then opens `openCaretMenu` with `linkMenuItems(suggestions, onPick)`. Options: `searchOnOpen` (focused search box from the start), `searchPrefix: '@'`, `maxVisibleRows: 5` (the list scrolls; the popup prefers below the line), `backspaceCloses` and `spaceCloses` (both act on an empty query). Escape always closes a `searchOnOpen` menu. Enter inserts via `buildWikiLinkInsert` (`wiki-link-insert.ts`); Escape/outside dispatch `triggerReinsertChange(pos, '@', query)` from `editor-context-menu.ts` (`@query` with the query selected, or a bare `@` caret when empty); space inserts `@ `; Backspace leaves nothing. When `suggest('')` returns nothing or rejects, the text or selection changed before it resolved, or the menu cannot be anchored, a literal `@` is typed at the caret instead. Registered from `wikiLinks()` whenever `config.suggest` is set; hosts that pass a `suggest` with no linkable notes therefore get a plain `@`. The insert position is the caret at the time the menu resolves/closes, not the keypress position.
