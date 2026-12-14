# Shared Markdown Editor

A CodeMirror 6 wrapper for editing and previewing markdown. Used by notes and the timeline card expansion; intended for any surface that needs to display or edit markdown.

## Boundary rules

- **No imports from `../notes/` or any other host module — and never from `src/renderer/relationships/` or `src/shared/relationships/`.** This directory must be reusable from any surface. If you find yourself wanting to import notes- or relationships-specific code, add a callback prop or inject an extension through `liveExtensions` instead. ESLint enforces the relationships rule (`eslint.config.js`, `no-restricted-imports`).
- **All file names are kebab-case.**
- **Host-specific behavior is injected, not detected.** No `if (isNotes)` branches. Add an optional config prop and have the host supply it.

## Module shape

- `markdown-editor.tsx` — `<MarkdownEditor>` React wrapper around CodeMirror 6.
- `markdown-preview.tsx` — `<MarkdownPreview>` thin read-only wrapper around `<MarkdownEditor>`. Use for non-editing surfaces (timeline card expansion, peek windows). No `onChange` required. Forwards its host's `liveExtensions`.
- `format-toolbar.tsx` — `<FormatToolbar>` markdown-formatting buttons. Renders a host-supplied `footerSlot` in the right side of the toolbar.
- All text the editor shows (toolbar tooltips, context-menu labels and keywords, link tooltips, the open-link prompt) comes from the `editor` namespace via `t()`, called when the menu or tooltip is built. Text the editor inserts into the document (`insert-templates.ts`, pasted-image alt text) is written to disk and stays English.
- `commands.ts` — pure CodeMirror commands (bold/italic/heading/list/etc). Safe to import standalone for custom toolbars.
- `theme.ts` — `editorThemeExtensions` styling + syntax highlighting.
- `extensions/wiki-links.ts` — `[[name|id]]` parsing, completion, click handler. Activated via `props.wikiLinks`.
- `extensions/editor-completions.ts` — the one autocompletion host every completion source registers on (`completionSources`, with `editorAutocompletion` and `completionReactivates`).
- `extensions/embedded-ranges.ts` — the `embeddedRanges` facet; see "Embedded ranges and host extensions" below.
- `extensions/wiki-link-insert.ts` — leaf module: the `WikiLinkSuggestion` type and pure `buildWikiLinkInsert`, shared by `wiki-links.ts` and `at-link-menu.ts`.
- `extensions/wiki-link-query.ts` — pure `WIKI_LINK_QUERY_RE` / `isInWikiLinkQuery(textBeforeCaret)`: detects an open `[[...` link query. Shared by `wiki-links.ts` (completion source) and `slash-trigger.ts` (to suppress the `/` menu mid-query) so the two definitions can't drift.
- `extensions/editor-context-menu.ts` — the editor's own menu (Copy / Paste / Delete / Formatting, plus any host `contextMenu.extraItems`) on plain editor text. Opens on right-click, on typing `/` at the caret (see `extensions/slash-trigger.ts`), and on Shift+F10 / the ContextMenu key. Exports `openCaretMenu`, which the `@` link search reuses, and the pure `triggerReinsertChange(pos, trigger, query)` / `typedTextChange(pos, text)` helpers that put a held-back trigger (or typed text) back into the document; `/` and `@` both use them. Registered unconditionally, after the mode compartment so the wiki-link contextmenu handler (live mode only) gets first refusal on `.cm-note-link` clicks.
- `extensions/at-link-menu.ts` — the `@` link search: pure `linkMenuItems`, plus `atLinkInputHandler(suggest)`, registered by `wikiLinks()` whenever `suggest` is configured (live mode). See "`@` link search" below.
- `extensions/slash-trigger.ts` — pure `isCaretMenuTrigger(state, pos)`: decides whether a typed trigger character (`/` or `@`) should open a caret menu instead of inserting a character. Never opens inside an embedded range.
- `extensions/decorations.ts` — markdown visual decorations (headings, bold, etc). A link's URL and brackets reveal together when any selection range touches the link (`selectionTouches`); other syntax marks reveal on the caret only, and read-only always hides them. `.cm-md-link` styling lives in the shared `theme.ts`, so links look the same in every editor.
- `extensions/image-decorations.ts` — renders `![alt](url)` as an inline image widget. Accepts `resolveSrc` to transform raw image paths (e.g. relative paths → `notes-asset://`).
- `extensions/image-paste.ts` — clipboard paste. Calls `props.imagePaste.onImagePaste(blob, mime)` and inserts the returned URL.
- `extensions/drop-link.ts` — drag-and-drop. Calls `props.dropLink.decodeDrop(event)` and inserts the returned markdown.
- `domain/markdown/` — pure markdown manipulation functions (toggle inline/block, insert templates). No IO.
- `domain/markdown/lists.ts` — everything about editing markdown lists, as pure text-to-text functions: nesting and renumbering behind Tab / Shift+Tab (`indentListItems` / `outdentListItems`) and the bullet / numbered toggles (`toggleBulletList` / `toggleOrderedList`), and leaving a list with Enter on an empty item (`leaveList`, the one function that adds lines). They parse with the editor grammar (incrementally, reusing the previous tree between steps, and without inline parsing, so a 400-line toggle takes milliseconds) and rewrite only the markers, indentation and numbers of existing lines. Wrapped by `indentListItemCommand` / `outdentListItemCommand` in `commands.ts`, which return false (so plain indentation runs) when no list item is selected, and by `bulletListCommand` / `orderedListCommand`.

## Props contract

- `content` / `onChange` — controlled document. `onChange` is optional when `readOnly` is true. A `content` that differs from the document replaces it (e.g. a file reloaded from disk). The comparison runs in a layout effect, so it always sees the document as it was when React committed that `content`. A passive effect could run after a later keystroke, and the editor's own earlier text would then replace the document.
- `readOnly` — when true, sets `EditorState.readOnly` and `EditorView.editable.of(false)`. Suppresses `highlightActiveLine`. `onChange` becomes optional.
- `isSourceMode` — toggles between live-decoration mode and plain source. Reconfigures a `Compartment`; never remounts.
- `images` — optional `{ resolveSrc?: (rawSrc: string) => string | null }`. Passed to `imageDecorations()`. Supply `resolveSrc` to render images with relative or non-`notes-asset://` URLs (e.g. timeline event bodies). Return `null` to skip rendering a given image.
- `savedInstance` / `onSaveInstance` — preserve doc + selection + undo history across host-level remounts (e.g., tab switching). The compartment is part of the saved instance and must round-trip.
- `viewRef` — imperative access for toolbars and focus management.
- `wikiLinks`, `imagePaste`, `dropLink` — optional host-supplied behaviors. Each is its own config object; omit to disable that feature entirely.
- `mdLinks` — optional `{ onOpenInternal?(rawUrl) }` for non-web markdown links `[text](url)`. Web links need no host config: the editor itself opens them in the default browser via `window.fsApi.openExternal` after a leave-the-app confirmation (`open-external-link.ts`, using `useConfirm`, so every editor must render under `ConfirmDialogProvider`). Ctrl/Cmd+click in editable editors, plain click in read-only ones; hovering a link shows its URL (`markdownLinkTooltip`).
- `liveExtensions` — optional host-supplied `Extension`, active in live mode only (source mode shows plain text). Installed in a nested `Compartment` inside the mode compartment's live branch and reconfigured in place when the value changes, so fields, plugins and in-flight picks survive. Hosts must memoize it: a new object reconfigures, so building one per render reconfigures on every render. This is how a host adds its own syntax (the relationships directives are one such host extension); the editor knows nothing about what it contains.
- `contextMenu.extraItems` — optional `EditorMenuExtraItems` (`(ctx: EditorMenuContext) => ContextMenuItem[]`) appended, after a separator, to the editor's own menu — both the right-click menu and the `/`-triggered one. `EditorMenuContext` gives the host the acted-on range (`from`/`to`), `selectedText`, and `replaceRange(text)` to replace it and refocus the editor. Read lazily each time a menu opens (via a ref), so changing the callback after mount takes effect on the next open without rebuilding the base extension layer.

## How to add a new read-only preview surface

Use `<MarkdownPreview>` — it accepts `content`, `images`, `wikiLinks`, `baseDir`, `className` and `liveExtensions`. A preview that must render host syntax receives that host's preview extensions through `liveExtensions` (for peek windows, the app injects them; see `src/renderer/peek/AGENTS.md`). Do not reach for a separate markdown library.

## How to add a new host

1. Import `MarkdownEditor` and `FormatToolbar` from `shared/markdown-editor`.
2. If you need wiki links, image paste, or drag-drop, build the config objects in a host-local `editor-bindings.ts`.
3. Mount `<FormatToolbar viewRef={viewRef} isEditable footerSlot={...} />` somewhere visible — usually a `<FooterPortal>` — and put host-specific controls (mode toggle, metadata panel, etc.) inside `footerSlot`.

## Tests

- `__tests__/markdown-editor.test.tsx` — wrapper behavior (mount, onChange, mode toggle, instance restore, viewRef lifecycle, footerSlot).
- `extensions/__tests__/*.test.ts` — per-extension unit tests.
- `domain/markdown/__tests__/*.test.ts` — pure function unit tests.

When you add a new extension, write its tests in `extensions/__tests__/`. When you change the wrapper's prop contract, update `markdown-editor.test.tsx` and the props table above.

## Editor architecture

### Extension stack

`<MarkdownEditor>` builds its extension list at mount time and never remounts for prop changes. The stack has two layers:

**Base extensions (always active, built once):**
CodeMirror standard extensions (history, keymaps, bracket matching, closeBrackets, etc.), the markdown language grammar with code language auto-detection, `editorThemeExtensions`, `EditorView.lineWrapping`, the `updateListener` that fires `onChange`, and `editorContextMenu({ readOnly, getExtraItems })` (the editor's own menu — see below). `imagePaste` and `dropLink` are pushed into this layer when their config objects are supplied — they must be fixed at mount and cannot be toggled.

Lists: Tab / Shift+Tab on a list item nest / un-nest it (`indentListItemCommand` / `outdentListItemCommand`, bound just before `indentWithTab`), fixing the text so each nested level is aligned under its parent's text and numbered from 1; any other line falls through to `indentWithTab`. Enter on an empty top-level item leaves the list through `leaveListCommand` (`leaveList` in `lists.ts`): the item's line becomes the caret line with a blank line between it and the items above and below, so the next paragraph is separate in every markdown app. Any other Enter continues a list through lang-markdown's `insertNewlineContinueMarkupCommand({ nonTightLists: false })`, where Enter on an empty nested item always steps out one level (the `markdown()` keymap is off; both Enter bindings are in the default-precedence base keymap next to Tab, `leaveListCommand` first; Backspace explicitly at `Prec.high`). Host Tab / Enter bindings at `Prec.high` or `Prec.highest` (directive blanks, completions) run first.

Lists inside `>` quotes work with all of these keys and the list buttons exactly as outside a quote: `lists.ts` measures columns, "top-level" and the text column after a line's quote prefix and the one space after it (read from lezer's `QuoteMark` nodes, and from the text on a setext underline, which lezer reports no mark for; `> > ` and `>` without a space work too), and every rewritten line keeps its prefix bytes, with a bare `>` as the quote's blank line. A line a quote absorbs without a `>` of its own (a lazy line) and a list item whose own content is a quote (`- > a`) are left as they are.

The bullet and numbered list buttons (toolbar, right-click Formatting submenu, Ctrl/Cmd+Shift+8 / 7) are nesting-aware: a plain line gets its marker after its own indentation, an item of the other kind is switched in place (children stay nested), and a nested line becomes item 1 of its own nested list, with the items below counting on. When every selected line already is that kind, the marker comes off like Backspace right after it: the text stays on its line, lined up under the item that owns the line above when that item keeps its marker (the outermost removed item's indentation when none does), and the numbers below count on without gaps. Blank lines and code in the selection are left alone (a caret on a single blank line still starts an empty item).

#### The editor's own context menu

`editorContextMenu` shows no menu at all in a read-only editor (right-click just suppresses the native OS menu and lets the event bubble to the host; the `/` trigger and Shift+F10/ContextMenu keymap are no-ops). In an editable editor the menu opens three ways, always in the same order: any `contextMenu.extraItems` first (e.g. "New note…"), then a separator (only when there were host items), then a Formatting submenu, then a separator, then Copy, Paste, Delete.

- **Right-click** — at the pointer, acting on the selection if the click landed inside it, otherwise a caret at the click point.
- **Typing `/`** — held back (not inserted) and the menu opens anchored at the caret's line, when `isCaretMenuTrigger` (`extensions/slash-trigger.ts`) says the caret is at a word boundary — the start of its line (any line, including an empty one, or right after a list/blockquote marker's space) or after whitespace — and not inside code, an open wiki-link `[[...` query (`extensions/wiki-link-query.ts`), or a URL/Link — this is what keeps `and/or`, `1/2`, and `http://` from ever triggering it. Escape (or clicking outside) re-inserts a literal `/`; Backspace drops it entirely; choosing an action runs it in place of the `/`. Typing `/` while there's a selection just types `/` normally (replacing the selection), it never opens the menu.
- **Typing `@`** — see "`@` link search" below; it shares `isCaretMenuTrigger` with `/`.
- **Shift+F10 / the ContextMenu key** — opens the same menu anchored at the caret, acting on the current selection, without the `/` bookkeeping (no re-insertion on Escape, Backspace doesn't close it).

**Mode compartment (hot-swappable via `Compartment`):**
`markdownDecorations()`, `imageDecorations(imagesConfig)`, `wikiLinks(...)`, `markdownLinkClick(...)`, and the nested live-extensions compartment (holding the host's `liveExtensions`) are all bundled inside a single `Compartment`. In source mode the compartment holds an empty array; in live mode it holds these. Switching mode calls `compartment.reconfigure(...)` — no editor recreation. The compartment instance is part of the `SavedEditorInstance` and must always round-trip with the state it belongs to.

### Read vs write mode

`readOnly` is applied once at mount by pushing `EditorState.readOnly.of(true)` and `EditorView.editable.of(false)` into the base extensions. `highlightActiveLine` is omitted in this case. Both read and write modes use the same CodeMirror instance with the same mode-compartment extensions — decorations, image widgets, and wiki-link widgets all work in read-only mode. `<MarkdownPreview>` is simply `<MarkdownEditor readOnly ... />` wrapped in a `<div>` for layout; it accepts `content`, `images`, `wikiLinks`, and `baseDir` (used by the peek stack for plain `<a>` link resolution).

### Host-local wiring: the `editor-bindings.ts` pattern

A host is responsible for constructing the config objects that activate optional editor behaviors. Notes does this in `src/renderer/notes/editor-bindings.ts`, which exports three factory functions:

- `makeImagePasteConfig(folder, campaignPath)` — returns an `ImagePasteConfig` with `onImagePaste` that saves the blob to `notes/{folder}/assets/pasted-*.ext` and returns a `notes-asset://` URL.
- `makeDropLinkConfig()` — returns a `DropLinkConfig` that decodes the `application/x-tabletop-timeline-note (`NOTE_DRAG_MIME`)` MIME type from sidebar drags and produces either a `![…](notes-asset://…)` or `[[label|id]]` insert.
- `makePeekWikiLinksConfig()` — returns the hover callbacks (`onHover`, `onHoverEnd`) that open/close the peek stack.

The host passes these config objects as `imagePaste`, `dropLink`, and a spread into `wikiLinks` props. The shared editor never knows about campaign paths, sidebar MIME types, or the peek system.

The event editor (`EventEditorModal.tsx`) follows the same approach with a simpler setup: no image paste, no drop-link, wiki-links wired inline with `suggestLinksForIndex`, `onOpenById`, peek hover callbacks, `knownIds`, and `entityLabelMap`. No `editor-bindings.ts` is needed when the config is short enough to build inline.

### How state flows into the editor

`knownIds` and `entityLabels` are React props on `WikiLinksHostConfig`, but they do **not** flow through React's prop update path in the usual way. After mount, the editor holds a stable CodeMirror view. When these props change (because the entity index updated), dedicated `useEffect` hooks dispatch `StateEffect`s directly onto the view:

```ts
view.dispatch({ effects: setKnownIds.of(wikiLinksConfig.knownIds) });
view.dispatch({ effects: setEntityLabels.of(wikiLinksConfig.entityLabels) });
```

Inside the wiki-links extension, `knownIdsField` and `entityLabelMapField` are `StateField`s that update in response to those effects. The decoration `StateField` rebuilds whenever either effect arrives (`e.is(setKnownIds) || e.is(setEntityLabels)`). This means decoration rebuilds are O(doc) but happen only when the index actually changes — not on every keystroke.

The same dispatch-based pattern applies to external content updates (file reloaded from disk) and mode toggles: all use `view.dispatch(...)` rather than remounting.

### Embedded ranges and host extensions

Some hosts embed their own syntax in the markdown (the relationships directives are one). `embeddedRanges` (`extensions/embedded-ranges.ts`) is a facet of `(state) => {from, to}[]` — the same shape as `EditorView.atomicRanges` — through which a host extension declares those spans. Generic features read it and stay out of them: `wiki-links.ts` neither decorates a link inside a range nor handles keys there, and `slash-trigger.ts` never opens the `/` menu inside one. Two helpers read the ranges: `isInsideEmbeddedRange(ranges, pos)` is strict-interior (a position on either edge is outside, so typing at the edge still behaves normally) and `isRangeWithinEmbedded(ranges, range)` is inclusive (a range whose edges touch the embedded range's edges still counts as within). Contributing a range needs only `embeddedRanges.of(...)`; the editor never learns what the range means.

Public exports (`index.ts`) that host extensions build on: `entityLabelMapField` and `setEntityLabels` (id-to-label lookup the host's own widgets read), `completionSources`, `editorAutocompletion` and `completionReactivates` (register choices on the shared autocompletion), and `embeddedRanges`.

### Key distinction

The editor is a shared rendering primitive. Hosts are responsible for wiring behavior via config objects; they must not modify the editor. If you find yourself wanting to add host-specific logic inside `markdown-editor.tsx`, add a callback prop instead and implement the behavior in the host's `editor-bindings.ts` (or inline).

## Common pitfalls

- **Don't put the campaign path or folder into the editor's props.** That's a notes-ism. Build the IO callback in the host and pass it as `imagePaste.onImagePaste`.
- **Don't add a sidebar drag MIME type here.** Add a `dropMimeType` + `decodeDrop` config instead.
- **The compartment and its state are paired.** Never share a compartment instance across editor mounts unless you also share the saved state it belongs to.
- **`wikiLinks.knownIds` drives broken-link highlighting.** An empty set means "don't highlight any links as broken yet" — pass `undefined` if the index hasn't loaded yet.

## `@` link search

Typing `@` where wiki links are configured (live mode) is held back and opens a caret-anchored menu of linkable notes and assets (`suggest('')`). The menu opens below the line when it fits, with a highlighted, focused search box showing `@` and the query above a list of 5 visible rows that scrolls; typing filters on title, id and path. It opens under the same rule as `/` (`isCaretMenuTrigger`), so `me@example.com`, code, URLs, links, embedded ranges and an open `[[` query just type `@`.

- **Enter** inserts `[[id]]` (or image markdown for an asset) at the caret.
- **Escape** or **clicking outside** types `@<query>` with the query selected, so typing replaces it; with an empty query it leaves a plain `@` with the caret after it.
- **Space** straight after `@` types a literal `@ `.
- **Backspace** on an empty search box closes the menu and leaves nothing.

## CodeMirror's own UI text

`editorPhrases()` (`editor-phrases.ts`) maps each English phrase CodeMirror's search, lint, autocomplete and view extensions show to an `editor:codemirror.*` message; the editor installs it once per mount via `EditorState.phrases`. Enabling an extension that shows new text means adding its phrases there.
