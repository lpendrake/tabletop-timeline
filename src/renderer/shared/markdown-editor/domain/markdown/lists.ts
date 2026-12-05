/**
 * Editing markdown lists: nesting and un-nesting items (Tab / Shift+Tab), the
 * bullet and numbered list toggles, and leaving a list with Enter on an empty
 * item. All of it fixes the document text itself — markers, indentation and
 * numbers — so the note reads the same in any other markdown renderer.
 *
 * Every entry point parses the text with the editor's own markdown grammar.
 * Except for `leaveList`, they only ever rewrite the leading whitespace and
 * marker of existing lines: no line is added, removed or moved, and the text
 * after the marker is never touched. The one exception is a paragraph line that
 * starts like a marker (`1987. was a year`, `2003) draft`): turning it into an
 * item treats that number as a marker and replaces it. Keeping it would read as
 * a nested list (`- 1987. was a year`), and a renderer already reads it as an
 * item once the line above is one. `leaveList` removes an empty item's marker
 * (and any `[ ]`) and adds a blank line on each side that has text next to it.
 * Tab moves apply a single-item step to each item in turn; the toggles change
 * every line that doesn't depend on another in one round, and repeat for the
 * rest. Between steps the text is re-parsed incrementally, reusing the previous
 * tree's fragments.
 *
 * Lists inside `>` quotes work like any other: columns, "top-level" and the
 * text column are measured after the line's quote prefix and the one space
 * after it, as CommonMark does (see `quotePrefix`), and every rewritten line
 * keeps its prefix bytes. A line the quote absorbs without a `>` of its own (a
 * lazy line) is left as it is, and so is a list item whose own content is a
 * quote (`- > a`). On text with no `>` everything works as it did before
 * quotes were handled.
 */

import { markdownLanguage } from '@codemirror/lang-markdown';
import { Text, countColumn } from '@codemirror/state';
import { TreeFragment, type SyntaxNode, type Tree } from '@lezer/common';
import type { MarkdownParser } from '@lezer/markdown';

import type { BlockResult } from './toggle-block';

export interface TextRange {
  from: number;
  to: number;
}

const TAB_SIZE = 4;

/** The number of spaces and tabs at the start of `text`, such as the gap after a marker. */
const leadingSpaces = (text: string): number => /^[ \t]*/.exec(text)![0].length;

/**
 * Where the content of line `i` starts: after its quote prefix and the
 * indentation that follows it.
 */
function contentStart(lines: Lines, i: number): number {
  const end = quotePrefix(lines, i).end;
  return end + leadingSpaces(lines.old[i].slice(end));
}

/** Whether line `i` has nothing but its quote prefix and whitespace. */
const isBlank = (lines: Lines, i: number): boolean =>
  lines.old[i].slice(quotePrefix(lines, i).end).trim() === '';

/**
 * Where a line's columns start counting: after its quote prefix (ending at
 * `end`) and the one space or tab that belongs to it, as CommonMark does. Lines
 * with no quote prefix count from their start.
 */
const afterPrefix = (line: string, end: number): number =>
  end > 0 && /[ \t]/.test(line[end] ?? '') ? end + 1 : end;

/** The column of offset `at` in `line`, counted from `base`. */
const columnFrom = (line: string, base: number, at: number): number =>
  countColumn(line, TAB_SIZE, at) - countColumn(line, TAB_SIZE, base);

/** The column of offset `at` in line `i`, counted from where its quote prefix ends. */
function columnOf(lines: Lines, i: number, at: number): number {
  const line = lines.old[i];
  return columnFrom(line, afterPrefix(line, quotePrefix(lines, i).end), at);
}

/**
 * The start of line `i` with its content at column `col` (counted after its
 * quote prefix): the prefix as it is, the space that belongs to it, then the
 * spaces that reach `col`.
 */
function indentation(lines: Lines, i: number, col: number): string {
  return indentAfter(lines.old[i], quotePrefix(lines, i).end, col);
}

/** `indentation` for a line whose quote prefix ends at `end`. */
function indentAfter(line: string, end: number, col: number): string {
  if (end === 0) return ' '.repeat(col);
  const gap = afterPrefix(line, end) > end ? line[end] : ' ';
  return line.slice(0, end) + gap + ' '.repeat(col);
}

/** Line `i` with only its quote prefix: the blank line of its quote. */
const blankLine = (lines: Lines, i: number): string =>
  lines.old[i].slice(0, quotePrefix(lines, i).end);

/** Whether line `i` is a lazy line: in a quote without a `>` for it, so text the quote merely continues. */
const isLazy = (lines: Lines, i: number): boolean => {
  const { marks, outer } = quotePrefix(lines, i);
  return marks < outer;
};

/** The offset where line `n` (zero-based) of `lines`, joined with newlines, starts. */
function lineOffset(lines: readonly string[], n: number): number {
  let offset = 0;
  for (let i = 0; i < n; i++) offset += lines[i].length + 1;
  return offset;
}

// ---- Items ---------------------------------------------------------------

interface ItemInfo {
  /** Zero-based index of the marker line. */
  line: number;
  /** Zero-based index of the line holding the item's last text. */
  endLine: number;
  /** Character offsets of the marker within its line. */
  markStart: number;
  markEnd: number;
  /** Columns, counted after the line's quote prefix: the marker's start, its end, and the text's start. */
  markerCol: number;
  endCol: number;
  /** Where the marker line's quote prefix ends. */
  prefixEnd: number;
  textCol: number;
  marker: Marker;
}

interface Marker {
  ordered: boolean;
  number: number;
  /** The bullet character, or the `.` / `)` after a number. */
  tail: string;
}

const isList = (node: SyntaxNode | null): node is SyntaxNode =>
  node !== null && (node.name === 'OrderedList' || node.name === 'BulletList');

function markerText(marker: Marker): string {
  return marker.ordered ? `${marker.number}${marker.tail}` : marker.tail;
}

function parseMarker(text: string): Marker {
  const tail = text.slice(-1);
  const number = /^\d+/.exec(text);
  return { ordered: number !== null, number: number ? Number(number[0]) : 0, tail };
}

/** Column of an item's text: the first non-space after the marker, or one past it when empty or code-indented. */
function textColumn(line: string, base: number, markEnd: number): number {
  const rest = line.slice(markEnd);
  const endCol = columnFrom(line, base, markEnd);
  const spaces = leadingSpaces(rest);
  if (spaces === rest.length) return endCol + 1;
  const textCol = columnFrom(line, base, markEnd + spaces);
  return textCol - endCol >= 5 ? endCol + 1 : textCol;
}

function describe(item: SyntaxNode, lines: Lines): ItemInfo {
  const { doc } = lines;
  const mark = item.getChild('ListMark')!;
  const line = doc.lineAt(mark.from);
  // A marker line's `>`s all come before its marker, and are as many as the quotes around the item.
  let prefixEnd = 0;
  for (let n = outerQuotes(item); n > 0; n--) {
    QUOTE_MARK.lastIndex = prefixEnd;
    if (!QUOTE_MARK.exec(line.text) || QUOTE_MARK.lastIndex > mark.from - line.from) break;
    prefixEnd = QUOTE_MARK.lastIndex;
  }
  const base = afterPrefix(line.text, prefixEnd);
  const markStart = mark.from - line.from;
  const markEnd = mark.to - line.from;
  // A ListItem normally ends at its last character; stay on that line if it ends at a line start.
  const last = doc.lineAt(item.to);
  const endLine = last.from === item.to && item.to > item.from ? last.number - 2 : last.number - 1;
  return {
    line: line.number - 1,
    endLine: Math.max(endLine, line.number - 1),
    markStart,
    markEnd,
    markerCol: columnFrom(line.text, base, markStart),
    endCol: columnFrom(line.text, base, markEnd),
    prefixEnd,
    textCol: textColumn(line.text, base, markEnd),
    marker: parseMarker(line.text.slice(markStart, markEnd)),
  };
}

const listItemSiblings = (item: SyntaxNode, direction: 'prev' | 'next'): SyntaxNode[] => {
  const siblings: SyntaxNode[] = [];
  const step = (node: SyntaxNode) => (direction === 'prev' ? node.prevSibling : node.nextSibling);
  for (let node = step(item); node; node = step(node)) {
    if (node.name === 'ListItem') siblings.push(node);
  }
  return siblings;
};

/** The last child of `node`, not counting the quote markers a quoted line leaves between blocks. */
function lastChild(node: SyntaxNode): SyntaxNode | null {
  let child = node.lastChild;
  while (child?.name === 'QuoteMark') child = child.prevSibling;
  return child;
}

/** The sibling before `node`, not counting quote markers. */
function previousNode(node: SyntaxNode): SyntaxNode | null {
  let prev = node.prevSibling;
  while (prev?.name === 'QuoteMark') prev = prev.prevSibling;
  return prev;
}

/** The item an indented item nests under: the one above it, or the last of a list directly above its own. */
function previousSibling(item: SyntaxNode): SyntaxNode | null {
  const prev = listItemSiblings(item, 'prev')[0];
  if (prev) return prev;
  const above = item.parent ? previousNode(item.parent) : null;
  return isList(above) ? lastChild(above) : null;
}

// ---- Line editing --------------------------------------------------------

interface Lines {
  /** The lines as parsed; never modified. */
  readonly old: readonly string[];
  /** The lines being produced. */
  readonly out: string[];
  readonly doc: Text;
  /** The tree the lines parse to. */
  readonly tree: Tree;
  /** Whether any line has a `>`: without one, no line has a quote prefix. */
  readonly quoted: boolean;
  /** `quotePrefix` of each line, once asked for. */
  readonly prefixes: (QuotePrefix | undefined)[];
}

/** The quote prefix of a line: the `>`s (and the spaces between them) before its content. */
interface QuotePrefix {
  /** Offset where the prefix ends: after its last `>`, 0 when the line has none. */
  end: number;
  /** How many `>`s it has. */
  marks: number;
  /** How many quotes of the document itself surround the line; more than `marks` for a lazy line. */
  outer: number;
}

const NO_PREFIX: QuotePrefix = { end: 0, marks: 0, outer: 0 };

/** One quote marker in a line's text: up to 3 spaces, then `>`. */
const QUOTE_MARK = / {0,3}>/y;

/**
 * How many of the quotes around `node` are quotes of the document itself, not
 * quotes inside a list item (`- > a`): lists in those are left to the normal
 * keys, and so are their lines.
 */
function outerQuotes(node: SyntaxNode): number {
  let count = 0;
  for (const up of ancestorsOrSelf(node)) {
    if (up.name === 'ListItem') count = 0;
    else if (up.name === 'Blockquote') count++;
  }
  return count;
}

/**
 * The quote prefix of line `i`: its first `>`s, as many as the quotes of the
 * document around it (a lazy line has fewer). Lezer puts every `QuoteMark` of a
 * continuation line in the innermost block, so the quotes are counted from the
 * last mark's ancestors. It reports none on a setext underline (`> ---`); there
 * the `>`s are read from the text. The result is kept for the parse.
 */
function quotePrefix(lines: Lines, i: number): QuotePrefix {
  const known = lines.prefixes[i];
  if (known) return known;
  let prefix = NO_PREFIX;
  if (lines.quoted) {
    const text = lines.old[i];
    const { from, to } = lines.doc.line(i + 1);
    const ends: number[] = [];
    let last: SyntaxNode | null = null;
    if (text.includes('>')) {
      lines.tree.iterate({
        from,
        to,
        enter: (ref) => {
          if (ref.name !== 'QuoteMark') return undefined;
          if (ref.from >= from && ref.to <= to) {
            ends.push(ref.to - from);
            last = ref.node;
          }
          return false;
        },
      });
    }
    const outer = outerQuotes(last ?? lines.tree.resolveInner(from, 1));
    for (let pos = ends[ends.length - 1] ?? 0; ends.length < outer; ) {
      QUOTE_MARK.lastIndex = pos;
      if (!QUOTE_MARK.exec(text)) break;
      pos = QUOTE_MARK.lastIndex;
      ends.push(pos);
    }
    const marks = Math.min(ends.length, outer);
    prefix = { end: marks > 0 ? ends[marks - 1] : 0, marks, outer };
  }
  lines.prefixes[i] = prefix;
  return prefix;
}

/**
 * Adds or removes `delta` columns on the non-blank lines `from..to` of an item
 * whose text started at column `textCol`. Only the whitespace up to that column
 * (the part that sets the nesting) is rewritten, as spaces, after the line's
 * quote prefix, which is kept and never cut into; anything after it, such as a
 * tab inside a code block, is kept byte for byte. Lines indented less than
 * `textCol` are lazy continuations of the item's paragraph: they follow it
 * only when `moveLazy` says the item changes nesting, so that they stay part of
 * its paragraph instead of turning into something else where it lands. Lines
 * a quote absorbs without a `>` of their own never move. Columns are counted
 * after each line's quote prefix.
 */
function shiftLines(
  lines: Lines,
  from: number,
  to: number,
  delta: number,
  textCol: number,
  moveLazy: boolean,
): void {
  if (delta === 0) return;
  for (let i = from; i <= to; i++) {
    const line = lines.old[i];
    if (isBlank(lines, i) || isLazy(lines, i)) continue;
    const indentEnd = contentStart(lines, i);
    if (!moveLazy && columnOf(lines, i, indentEnd) < textCol) continue;
    let end = afterPrefix(line, quotePrefix(lines, i).end);
    while (end < indentEnd && columnOf(lines, i, end) < textCol) end++;
    const width = columnOf(lines, i, end);
    const newWidth = Math.max(0, width + delta);
    if (newWidth !== width) lines.out[i] = indentation(lines, i, newWidth) + line.slice(end);
  }
}

/**
 * Puts an item's marker line at `col` with `marker`, shifting the item's other
 * lines by however far its text column moved. Returns the new text column.
 */
function relocate(lines: Lines, item: ItemInfo, col: number, marker: Marker): number {
  const line = lines.old[item.line];
  const prefix =
    col === item.markerCol ? line.slice(0, item.markStart) : indentAfter(line, item.prefixEnd, col);
  const text = markerText(marker);
  const newLine = prefix + text + line.slice(item.markEnd);
  lines.out[item.line] = newLine;
  const textCol = textColumn(
    newLine,
    afterPrefix(newLine, item.prefixEnd),
    prefix.length + text.length,
  );
  const delta = textCol - item.textCol;
  shiftLines(lines, item.line + 1, item.endLine, delta, item.textCol, col !== item.markerCol);
  return textCol;
}

/** What happens to a list item in the operation being counted on. */
type ItemChange =
  /** It gets a number of its own, the next one. */
  | 'numbered'
  /** It turns into a bullet. */
  | 'bullet'
  /** It loses its marker. */
  | 'removed';

interface Count {
  /** Whether the items being looked at are counting on from a change. */
  counting: boolean;
  /** Whether the next item takes its number whether or not it was counting on. */
  forced: boolean;
  /** The previous item's number, as it was and as it now is. */
  oldNumber: number;
  number: number;
}

/**
 * Walks `items`, one ordered list's items from some point on, and numbers each
 * so the list counts on from the changes (`changeOf`). An item right after a
 * changed one counts on from it when it was already counting up by one, or
 * always when it must restart (after a bullet, or when no numbered item is
 * left before it); the first that wasn't counting stops it. Returns whether
 * any item's text moved sideways (a number gaining or losing a digit), which
 * moves its children with it.
 */
function countOn(
  lines: Lines,
  items: readonly SyntaxNode[],
  changeOf: (info: ItemInfo) => ItemChange | undefined,
  start: Count,
): boolean {
  let moved = false;
  let { counting, forced, oldNumber, number } = start;
  for (const item of items) {
    const info = describe(item, lines);
    const change = changeOf(info);
    let next = info.marker.number;
    if (change === 'numbered') {
      next = number + 1;
      counting = true;
      forced = true;
    } else if (change === 'bullet') {
      next = 0;
      counting = true;
      forced = true;
    } else if (change === 'removed') {
      next = number;
      forced ||= number === 0;
      counting = true;
    } else if (counting && (forced || info.marker.number === oldNumber + 1)) {
      next = number + 1;
      forced = false;
    } else {
      counting = false;
    }
    oldNumber = info.marker.number;
    number = next;
    if ((change === undefined || change === 'numbered') && next !== info.marker.number) {
      const textCol = relocate(lines, info, info.markerCol, { ...info.marker, number: next });
      moved ||= textCol !== info.textCol;
    }
  }
  return moved;
}

/**
 * Renumbers the ordered-list items after `item`: each counts on from the one
 * before it, stopping at the first that wasn't already counting up by one.
 * `oldBase` / `newBase` are the number of the item before, as it was and as it
 * now is.
 */
function renumberAfter(lines: Lines, item: SyntaxNode, oldBase: number, newBase: number): void {
  if (item.parent?.name !== 'OrderedList') return;
  const start = { counting: true, forced: false, oldNumber: oldBase, number: newBase };
  countOn(lines, listItemSiblings(item, 'next'), () => undefined, start);
}

// ---- Single-item moves ---------------------------------------------------

interface Parsed {
  lines: Lines;
  /** Fragments of `lines.tree`, for parsing the next version of the text incrementally. */
  fragments: readonly TreeFragment[];
}

/**
 * The editor's markdown grammar without its inline parsers. Lists are decided
 * by the block parser alone, and skipping emphasis, links and the like makes
 * each of the many re-parses a list operation does several times cheaper.
 */
const blockParser = (markdownLanguage.parser as MarkdownParser).configure({
  remove: [
    'Escape',
    'Entity',
    'InlineCode',
    'HTMLTag',
    'Emphasis',
    'Strikethrough',
    'HardBreak',
    'Link',
    'Image',
    'Autolink',
    'Subscript',
    'Superscript',
    'Emoji',
    'LinkEnd',
  ],
});

function makeLines(old: readonly string[], tree: Tree, quoted: boolean): Lines {
  return { old, out: old.slice(), doc: Text.of(old.slice()), tree, quoted, prefixes: [] };
}

function parse(text: string): Parsed {
  const tree = blockParser.parse(text);
  const lines = makeLines(text.split('\n'), tree, text.includes('>'));
  return { lines, fragments: TreeFragment.addTree(tree) };
}

/**
 * Parses `out`, a version of `previous`'s lines with the same line count,
 * reusing what it can of the previous tree. Returns `previous` itself when
 * nothing changed.
 */
function reparse(previous: Parsed, out: readonly string[]): Parsed {
  const { old, doc } = previous.lines;
  let first = 0;
  while (first < old.length && old[first] === out[first]) first++;
  if (first === old.length) return previous;
  let last = old.length - 1;
  while (old[last] === out[last]) last--;

  const fromA = doc.line(first + 1).from;
  const toB = lineOffset(out, last) + out[last].length;
  const change = { fromA, toA: doc.line(last + 1).to, fromB: fromA, toB };
  const fragments = TreeFragment.applyChanges(previous.fragments, [change]);
  const tree = blockParser.parse(out.join('\n'), fragments);
  // The edits never add a `>`, so text without one stays without.
  return {
    lines: makeLines(out, tree, previous.lines.quoted),
    fragments: TreeFragment.addTree(tree, fragments),
  };
}

/** The innermost syntax node at the first non-space character of `line`. */
function nodeOnLine(parsed: Parsed, line: number): SyntaxNode {
  const { doc } = parsed.lines;
  return parsed.lines.tree.resolveInner(
    doc.line(line + 1).from + contentStart(parsed.lines, line),
    1,
  );
}

const markerLine = (item: SyntaxNode, doc: Text): number => doc.lineAt(item.from).number - 1;

/** The outermost item whose marker is on `line`. */
function itemOnLine(parsed: Parsed, line: number): SyntaxNode | null {
  let found: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = nodeOnLine(parsed, line); node; node = node.parent) {
    if (node.name === 'ListItem' && markerLine(node, parsed.lines.doc) === line) found = node;
  }
  return found;
}

function indentOne(parsed: Parsed, line: number): Parsed {
  const item = itemOnLine(parsed, line);
  const prev = item && previousSibling(item);
  if (!item || !prev) return parsed;
  const { lines } = parsed;
  const info = describe(item, lines);

  const prevLast = lastChild(prev);
  const joined = isList(prevLast) ? lastChild(prevLast) : null;
  if (joined) {
    const last = describe(joined, lines);
    const marker = last.marker.ordered
      ? { ...last.marker, number: last.marker.number + 1 }
      : last.marker;
    relocate(lines, info, last.markerCol, marker);
  } else {
    const marker = info.marker.ordered ? { ...info.marker, number: 1 } : info.marker;
    relocate(lines, info, describe(prev, lines).textCol, marker);
  }

  const before = listItemSiblings(item, 'prev')[0];
  const newBase = before ? describe(before, lines).marker.number : info.marker.number - 1;
  renumberAfter(lines, item, info.marker.number, newBase);
  return reparse(parsed, lines.out);
}

function outdentOne(parsed: Parsed, line: number): Parsed {
  const item = itemOnLine(parsed, line);
  const list = item?.parent;
  const parent = list?.parent;
  if (!item || !list || !isList(list) || parent?.name !== 'ListItem') return parsed;
  const { lines } = parsed;
  const info = describe(item, lines);
  const parentInfo = describe(parent, lines);

  const marker: Marker = parentInfo.marker.ordered
    ? { ...parentInfo.marker, number: parentInfo.marker.number + 1 }
    : parentInfo.marker;
  const textCol = relocate(lines, info, parentInfo.markerCol, marker);
  const delta = textCol - info.textCol;

  // The items below become children of the moved item.
  const rest = listItemSiblings(item, 'next');
  const itemLast = lastChild(item);
  const existing = isList(itemLast) ? lastChild(itemLast) : null;
  const joined = existing ? describe(existing, lines) : null;
  let col = textCol;
  if (joined) col = Math.max(0, joined.markerCol + delta);
  rest.forEach((next, i) => {
    const nextInfo = describe(next, lines);
    let childMarker = nextInfo.marker;
    if (joined) {
      childMarker = joined.marker.ordered
        ? { ...joined.marker, number: joined.marker.number + 1 + i }
        : joined.marker;
    } else if (childMarker.ordered) {
      childMarker = { ...childMarker, number: 1 + i };
    }
    relocate(lines, nextInfo, col, childMarker);
  });

  renumberAfter(lines, parent, parentInfo.marker.number, marker.number);
  return reparse(parsed, lines.out);
}

// ---- Selection → items ---------------------------------------------------

/** The first and last line (zero-based) a range touches; a range ending at a line start doesn't touch that line. */
function linesOfRange(doc: Text, { from, to }: TextRange): { first: number; last: number } {
  const first = doc.lineAt(from);
  const last = doc.lineAt(to);
  const end = to > from && last.from === to ? last.number - 1 : last.number;
  return { first: first.number - 1, last: end - 1 };
}

/** Marker lines of the top-most list items the ranges touch. */
function targetLines(parsed: Parsed, ranges: readonly TextRange[]): number[] {
  const { lines } = parsed;
  const { doc } = lines;
  const touched = new Set<number>();
  for (const range of ranges) {
    const { first, last } = linesOfRange(doc, range);
    for (let n = first; n <= last; n++) touched.add(n);
  }

  const targets: SyntaxNode[] = [];
  lines.tree.iterate({
    enter: (ref) => {
      if (ref.name !== 'ListItem') return undefined;
      const mark = ref.node.getChild('ListMark');
      const line = mark && doc.lineAt(mark.from);
      // The marker is first on its line: only its quote prefix and spaces come before it.
      if (
        line &&
        touched.has(line.number - 1) &&
        mark.from - line.from === contentStart(lines, line.number - 1)
      ) {
        targets.push(ref.node);
      }
      return undefined;
    },
  });

  const starts = new Set(targets.map((t) => t.from));
  const topMost = targets.filter((t) => {
    for (let p = t.parent; p; p = p.parent) {
      if (p.name === 'ListItem' && starts.has(p.from)) return false;
    }
    return true;
  });
  return topMost.map((t) => doc.lineAt(t.getChild('ListMark')!.from).number - 1);
}

function moveItems(
  text: string,
  ranges: readonly TextRange[],
  moveOne: (parsed: Parsed, line: number) => Parsed,
): string | null {
  let parsed = parse(text);
  const lines = targetLines(parsed, ranges);
  if (lines.length === 0) return null;
  for (const [i, line] of lines.entries()) {
    const next = moveOne(parsed, line);
    if (i === 0 && next === parsed) return text;
    parsed = next;
  }
  return parsed.lines.old.join('\n');
}

/** null = no list item marker line in the ranges (caller falls back to plain indentation);
 *  otherwise the new text (identical when nothing could move). Never adds or removes lines. */
export function indentListItems(text: string, ranges: readonly TextRange[]): string | null {
  return moveItems(text, ranges, indentOne);
}

/** Counterpart of `indentListItems`: moves each item out to follow its parent item. */
export function outdentListItems(text: string, ranges: readonly TextRange[]): string | null {
  return moveItems(text, ranges, outdentOne);
}

// ---- Bullet and numbered list toggles ------------------------------------

const BULLET: Marker = { ordered: false, number: 0, tail: '-' };
const numberedMarker = (number: number): Marker => ({ ordered: true, number, tail: '.' });

/** Lines a list toggle never touches: code. */
const UNTOUCHED_BLOCKS = new Set(['FencedCode', 'CodeBlock']);

interface ToggleTarget {
  line: number;
  /** The list item whose marker is on the line, or null for a plain line. */
  item: SyntaxNode | null;
  info: ItemInfo | null;
}

/**
 * The lines `first..last` a list toggle acts on. Blank lines (unless one is the
 * only line selected, which starts a new item), lines in code, lines in a quote
 * that is an item's content, lines a quote absorbs without a `>` of their own,
 * and the indented text lines of a selected item (they move with it) are left
 * out.
 */
function toggleTargets(parsed: Parsed, first: number, last: number): ToggleTarget[] {
  const { lines } = parsed;
  const { doc } = lines;
  const targets: ToggleTarget[] = [];
  for (let line = first; line <= last; line++) {
    if (isBlank(lines, line) && first !== last) continue;
    let item: SyntaxNode | null = null;
    let owner: SyntaxNode | null = null;
    let untouched = false;
    let quotes = 0;
    const at = nodeOnLine(parsed, line);
    for (let node: SyntaxNode | null = at; node; node = node.parent) {
      if (UNTOUCHED_BLOCKS.has(node.name)) untouched = true;
      else if (node.name === 'Blockquote') quotes++;
      else if (node.name === 'ListItem') {
        if (markerLine(node, doc) === line) item = node;
        else owner ??= node;
      }
    }
    // A quote with a list item around it is that item's content.
    if (untouched || isLazy(lines, line) || quotes > outerQuotes(at)) continue;
    if (!item && owner && markerLine(owner, doc) >= first) {
      const indent = columnOf(lines, line, contentStart(lines, line));
      if (indent >= describe(owner, lines).textCol) continue;
    }
    targets.push({ line, item, info: item && describe(item, lines) });
  }
  return targets;
}

interface ItemTarget {
  line: number;
  item: SyntaxNode;
  info: ItemInfo;
}

/** The targets as items, when every one of them is an item of the given kind. */
function itemsOfKind(targets: readonly ToggleTarget[], ordered: boolean): ItemTarget[] | null {
  const items: ItemTarget[] = [];
  for (const { line, item, info } of targets) {
    if (!item || info?.marker.ordered !== ordered) return null;
    items.push({ line, item, info });
  }
  return items;
}

/** The line with its marker and the spaces after it dropped. */
function withoutMarker(line: string, info: ItemInfo): string {
  const rest = line.slice(info.markEnd);
  const spaces = leadingSpaces(rest);
  if (spaces === rest.length) return '';
  // Five or more spaces make the text an indented code block: only one belongs to the marker.
  const oneSpace = info.textCol === info.endCol + 1;
  return rest.slice(oneSpace ? 1 : spaces);
}

/**
 * Whether a line of `item` (its own lines and its child items' marker lines,
 * not what is nested deeper) sits at or past column `limit` while still being
 * part of the item's text.
 */
function hasLinesPast(lines: Lines, item: SyntaxNode, info: ItemInfo, limit: number): boolean {
  const nested = new Set<number>();
  for (let list = item.firstChild; list; list = list.nextSibling) {
    for (let child = list.firstChild; child; child = child.nextSibling) {
      if (child.name !== 'ListItem') continue;
      const end = describe(child, lines).endLine;
      for (let i = markerLine(child, lines.doc) + 1; i <= end; i++) nested.add(i);
    }
  }
  for (let i = info.line + 1; i <= info.endLine; i++) {
    if (isBlank(lines, i) || nested.has(i) || isLazy(lines, i)) continue;
    const column = columnOf(lines, i, contentStart(lines, i));
    if (column >= info.textCol && column >= limit) return true;
  }
  return false;
}

/** Whether `node` is inside a list item. */
function inListItem(node: SyntaxNode): boolean {
  for (const up of ancestorsOrSelf(node)) if (up.name === 'ListItem') return true;
  return false;
}

/** The start of the innermost quote `node` is in, or -1 when it is in none. */
function quoteOf(node: SyntaxNode): number {
  for (const up of ancestorsOrSelf(node)) if (up.name === 'Blockquote') return up.from;
  return -1;
}

/** `node` and its ancestors, innermost first. */
function* ancestorsOrSelf(node: SyntaxNode): Generator<SyntaxNode> {
  for (let up: SyntaxNode | null = node; up; up = up.parent) yield up;
}

/**
 * Takes the marker off each target item, like Backspace right after it: the
 * text stays on its line, lined up under the text of the item that owns the
 * line above (when that is a kept item in the same quote), or at the
 * indentation of the outermost removed item when no kept item owns it. Numbered
 * items below count on.
 */
function removeMarkers(parsed: Parsed, targets: readonly ItemTarget[]): string[] {
  const { lines } = parsed;
  const removed = new Set(targets.map((t) => t.line));
  // The kept item each removed line ends up under, if any.
  const owners = new Map<number, SyntaxNode | null>();
  const ownerOf = (node: SyntaxNode, quote: number): SyntaxNode | null => {
    for (const up of ancestorsOrSelf(node)) {
      if (up.name !== 'ListItem') continue;
      const line = markerLine(up, lines.doc);
      if (removed.has(line)) return owners.get(line) ?? null;
      return quoteOf(up) === quote ? up : null;
    }
    return null;
  };

  for (const { line, item, info } of targets) {
    let above = line - 1;
    while (above >= 0 && isBlank(lines, above)) above--;
    const owner = above >= 0 ? ownerOf(nodeOnLine(parsed, above), quoteOf(item)) : null;
    owners.set(line, owner);

    let col = info.markerCol;
    for (let up = item.parent; up; up = up.parent) {
      if (up.name !== 'ListItem') continue;
      if (!removed.has(markerLine(up, lines.doc))) break;
      col = describe(up, lines).markerCol;
    }
    const text = withoutMarker(lines.old[line], info);
    const indent = owner ? describe(owner, lines).textCol : col;
    lines.out[line] =
      text === '' ? blankLine(lines, line) : indentation(lines, line, indent) + text;
    // The item's own lines move with its text when leaving them would put them
    // 4+ columns past it (code, or lazy text); nested items otherwise stay put.
    if (hasLinesPast(lines, item, info, indent + 4))
      shiftLines(lines, line + 1, info.endLine, indent - info.textCol, info.textCol, false);
  }

  const lists = new Set<SyntaxNode>();
  for (const { item } of targets) {
    if (item.parent?.name === 'OrderedList') lists.add(item.parent);
  }
  for (const list of lists) {
    const start = { counting: false, forced: false, oldNumber: 0, number: 0 };
    countOn(lines, itemsOf(list), (i) => (removed.has(i.line) ? 'removed' : undefined), start);
  }
  return lines.out;
}

/** The first list item directly inside `list`. */
function firstItem(list: SyntaxNode): SyntaxNode | null {
  let node = list.firstChild;
  while (node && node.name !== 'ListItem') node = node.nextSibling;
  return node;
}

/** The list items directly inside `list`, in order. */
function itemsOf(list: SyntaxNode): SyntaxNode[] {
  const items: SyntaxNode[] = [];
  for (let node = list.firstChild; node; node = node.nextSibling) {
    if (node.name === 'ListItem') items.push(node);
  }
  return items;
}

const LOOKS_LIKE_ITEM = /^(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/;

/** A marker followed by text, at the start of a line's content. */
const ITEM_MARKER_WITH_TEXT = /^(?:[-+*]|\d{1,9}[.)])[ \t]+(?=\S)/;

/**
 * The lines of `remaining` that can be changed together, because none depends
 * on how another turns out. The rest wait for the next round. Waiting lines
 * are those inside the lines of an item about to be switched to the other kind
 * (it moves them along), and plain-looking lines that read like an item
 * (`2. x`, an indented `- y`) after another line in the round: once the
 * lines above have markers, they may well turn into items of their own.
 */
function outermostLines(parsed: Parsed, remaining: readonly number[], ordered: boolean): number[] {
  const { lines } = parsed;
  const spans: ItemInfo[] = [];
  const isItem = new Map<number, boolean>();
  for (const line of remaining) {
    const item = itemOnLine(parsed, line);
    isItem.set(line, item !== null);
    const info = item && describe(item, lines);
    if (info && info.marker.ordered !== ordered) spans.push(info);
  }
  const wave: number[] = [];
  for (const line of remaining) {
    const item = isItem.get(line);
    if (item && spans.some((s) => line > s.line && line <= s.endLine)) continue;
    if (
      !item &&
      wave.length > 0 &&
      LOOKS_LIKE_ITEM.test(lines.old[line].slice(contentStart(lines, line))) &&
      !ITEM_MARKER_WITH_TEXT.test(lines.old[line].slice(contentStart(lines, line)))
    )
      continue;
    wave.push(line);
  }
  return wave;
}

/**
 * Gives each line in `wave` a bullet or a `1.`: a plain line gets the marker
 * after its own indentation, and an item of the other kind is switched in
 * place, its own lines and children moving with its text. Returns the lines
 * that changed.
 */
function placeMarkers(parsed: Parsed, wave: readonly number[], marker: Marker): Set<number> {
  const { lines } = parsed;
  const placed = new Set<number>();
  for (const line of wave) {
    const item = itemOnLine(parsed, line);
    const info = item && describe(item, lines);
    if (info?.marker.ordered === marker.ordered) continue;
    if (info) relocate(lines, info, info.markerCol, marker);
    else {
      const above = line > 0 && inListItem(nodeOnLine(parsed, line - 1));
      lines.out[line] = insertMarker(lines, line, markerText(marker), above);
    }
    placed.add(line);
  }
  return placed;
}

/**
 * `line` with `marker` and a space put at the start of its content. Text that
 * already starts like a marker is paragraph text that merely looks like an
 * item, so the new marker takes its place. A bare marker is replaced too when
 * the line above is in a list item (it is a lazy line of it); otherwise it
 * stays, since a bare `-` under a paragraph is a heading underline.
 */
function insertMarker(lines: Lines, i: number, marker: string, underItem: boolean): string {
  const line = lines.out[i];
  const prefixEnd = quotePrefix(lines, i).end;
  const start = prefixEnd + leadingSpaces(line.slice(prefixEnd));
  const text = line.slice(start);
  const bare = LOOKS_LIKE_ITEM.test(text) && !ITEM_MARKER_WITH_TEXT.test(text);
  if (bare && !underItem) return line;
  const looksLike = ITEM_MARKER_WITH_TEXT.exec(text);
  const gap = prefixEnd > 0 && start === prefixEnd ? ' ' : '';
  const rest = bare ? '' : looksLike ? text.slice(looksLike[0].length) : text;
  return `${line.slice(0, start)}${gap}${marker} ${rest}`;
}

/**
 * Bullets for the lines of `wave`. Numbered items that used to follow a
 * switched item restart at 1, so they stay a list of their own.
 */
function bulletRound(parsed: Parsed, wave: readonly number[]): Parsed {
  const { lines } = parsed;
  const switched = placeMarkers(parsed, wave, BULLET);
  const lists = new Set<SyntaxNode>();
  for (const line of switched) {
    const list = itemOnLine(parsed, line)?.parent;
    if (list?.name === 'OrderedList') lists.add(list);
  }
  for (const list of lists) {
    const start = { counting: false, forced: false, oldNumber: 0, number: 0 };
    countOn(lines, itemsOf(list), (i) => (switched.has(i.line) ? 'bullet' : undefined), start);
  }
  return reparse(parsed, lines.out);
}

/**
 * Numbers the lines of `placed`, each after the item before it in its list and
 * with the items below counting on. A list nested in an item whose text moved
 * sideways is numbered after a re-parse, so both edits apply to the same text.
 * Returns the new text and whether any item's text moved sideways.
 */
function numberPlaced(
  parsed: Parsed,
  placed: ReadonlySet<number>,
): { parsed: Parsed; moved: boolean } {
  let current = parsed;
  const firstLinesByDepth = new Map<number, Set<number>>();
  for (const line of placed) {
    const list = itemOnLine(current, line)?.parent;
    const first = list?.name === 'OrderedList' ? firstItem(list) : null;
    if (!list || !first) continue;
    let depth = 0;
    for (let up = list.parent; up; up = up.parent) if (up.name === 'ListItem') depth++;
    const lines = firstLinesByDepth.get(depth) ?? new Set<number>();
    lines.add(markerLine(first, current.lines.doc));
    firstLinesByDepth.set(depth, lines);
  }

  let moved = false;
  let movedAtDepth = false;
  for (const depth of [...firstLinesByDepth.keys()].sort((a, b) => a - b)) {
    if (movedAtDepth) current = reparse(current, current.lines.out);
    movedAtDepth = false;
    for (const firstLine of firstLinesByDepth.get(depth)!) {
      const list = itemOnLine(current, firstLine)!.parent!;
      const start = { counting: false, forced: false, oldNumber: 0, number: 0 };
      const change = (i: ItemInfo) => (placed.has(i.line) ? ('numbered' as const) : undefined);
      movedAtDepth = countOn(current.lines, itemsOf(list), change, start) || movedAtDepth;
    }
    moved ||= movedAtDepth;
  }
  return { parsed: reparse(current, current.lines.out), moved };
}

/**
 * Numbers for the lines of `wave`: each takes the next number of the list it
 * lands in (1 when it starts one). A number gaining or losing a digit can
 * change which item its neighbours nest under, so the numbering goes again on
 * the new text until nothing moves sideways. `plain` are the lines that were
 * plain text when the toggle began: if an earlier round already turned one into
 * an ordered item, it is numbered like the lines placed now.
 *
 * Passes end as soon as nothing moves sideways. A number depends only on the
 * items before it, so the passes settle from the top down and at most one pass
 * per placed line, plus a last one that finds nothing moving, can be needed.
 * Past that limit the text of the last pass is returned.
 */
function numberRound(parsed: Parsed, wave: readonly number[], plain: ReadonlySet<number>): Parsed {
  const placed = placeMarkers(parsed, wave, numberedMarker(1));
  for (const line of wave) if (plain.has(line)) placed.add(line);
  let current = reparse(parsed, parsed.lines.out);
  for (let pass = 0; pass <= placed.size; pass++) {
    const result = numberPlaced(current, placed);
    current = result.parsed;
    if (!result.moved) break;
  }
  return current;
}

/**
 * Gives every target line a bullet or a number, whatever it is now. Lines that
 * don't depend on each other change together in one round; items nested in
 * another switched item follow in the next.
 */
function addMarkers(parsed: Parsed, targets: readonly ToggleTarget[], ordered: boolean): Parsed {
  let current = parsed;
  let remaining = targets.map((t) => t.line);
  const plain = new Set(targets.filter((t) => !t.item).map((t) => t.line));
  while (remaining.length > 0) {
    const wave = outermostLines(current, remaining, ordered);
    current = ordered ? numberRound(current, wave, plain) : bulletRound(current, wave);
    const done = new Set(wave);
    remaining = remaining.filter((line) => !done.has(line));
  }
  return current;
}

function toggleList(text: string, from: number, to: number, ordered: boolean): BlockResult {
  const parsed = parse(text);
  const { doc } = parsed.lines;
  const { first, last } = linesOfRange(doc, { from, to });
  const targets = toggleTargets(parsed, first, last);
  if (targets.length === 0) return { text, from, to };

  const items = itemsOfKind(targets, ordered);
  const result = items
    ? reparse(parsed, removeMarkers(parsed, items))
    : addMarkers(parsed, targets, ordered);

  const lines = result.lines.old;
  const blockFrom = doc.line(first + 1).from;
  const blockTo = lineOffset(lines, last) + lines[last].length;
  return { text: lines.join('\n'), from: blockFrom, to: blockTo };
}

/**
 * Turns each selected line into a bullet item, or, when every line already is
 * one, back into plain text. Nested items keep their indentation.
 */
export function toggleBulletList(text: string, from: number, to: number): BlockResult {
  return toggleList(text, from, to, false);
}

/**
 * Turns each selected line into a numbered item, or, when every line already
 * is one, back into plain text. Each nested list is numbered from 1.
 */
export function toggleOrderedList(text: string, from: number, to: number): BlockResult {
  return toggleList(text, from, to, true);
}

// ---- Leaving a list ------------------------------------------------------

/** What is left of an empty item's line after its marker: spaces, or an empty task box. */
const EMPTY_ITEM_REST = /^[ \t]*(?:\[[ xX]\][ \t]*)?$/;

/** Whether `item` has no list inside it and no line after its marker line other than lazy ones (indented less than its text). */
function isSingleLine(parsed: Parsed, item: SyntaxNode, info: ItemInfo): boolean {
  const hasChildList = item.getChild('BulletList') ?? item.getChild('OrderedList');
  return !hasChildList && !hasLinesPast(parsed.lines, item, info, 0);
}

/**
 * What Enter does on an empty top-level list item whose marker line holds the
 * caret: the item's line becomes the empty caret line, with a blank line kept
 * between it and any text above and below, so that text typed there is a
 * paragraph of its own in any markdown renderer. In a quote the caret line
 * keeps the quote prefix and the blank lines are the bare prefix. Numbers
 * below count on from the item above. Returns the new text and caret, or null
 * when the key is not for this to handle (a nested, non-empty or multi-line
 * item, a caret inside the marker, or no item at all).
 */
export function leaveList(text: string, pos: number): { text: string; caret: number } | null {
  const parsed = parse(text);
  const { doc, old } = parsed.lines;
  const caretLine = doc.lineAt(pos);
  const index = caretLine.number - 1;
  const item = itemOnLine(parsed, index);
  const list = item?.parent;
  if (!item || !list || !isList(list)) return null;
  for (let up = list.parent; up; up = up.parent) if (up.name === 'ListItem') return null;

  const info = describe(item, parsed.lines);
  if (pos - caretLine.from < info.markEnd || !isSingleLine(parsed, item, info)) return null;
  if (!EMPTY_ITEM_REST.test(old[index].slice(info.markEnd))) return null;

  const lines = parsed.lines;
  if (list.name === 'OrderedList') {
    const start = { counting: false, forced: false, oldNumber: 0, number: 0 };
    countOn(lines, itemsOf(list), (i) => (i.line === index ? 'removed' : undefined), start);
  }

  const out = lines.out.slice(0, index);
  if (index > 0 && !isBlank(lines, index - 1)) out.push(blankLine(lines, index));
  const newLine = indentation(lines, index, 0);
  out.push(newLine);
  const caretIndex = out.length - 1;
  if (index + 1 < old.length && !isBlank(lines, index + 1)) out.push(blankLine(lines, index));
  out.push(...lines.out.slice(index + 1));
  return { text: out.join('\n'), caret: lineOffset(out, caretIndex) + newLine.length };
}
