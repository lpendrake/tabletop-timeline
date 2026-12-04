/**
 * Nesting and un-nesting of markdown list items (Tab / Shift+Tab), fixing the
 * document text itself — indentation and numbers — so the note reads the same
 * in any other markdown renderer.
 *
 * Both entry points parse the text with the editor's own markdown grammar and
 * only ever rewrite the leading whitespace and marker of existing lines: no
 * line is added, removed or moved, and no content is changed. A multi-item
 * move applies the single-item operation to each top-most item in turn,
 * re-parsing in between.
 */

import { markdownLanguage } from '@codemirror/lang-markdown';
import { Text, countColumn } from '@codemirror/state';
import type { SyntaxNode, Tree } from '@lezer/common';

export interface TextRange {
  from: number;
  to: number;
}

const TAB_SIZE = 4;

// ---- Items ---------------------------------------------------------------

interface ItemInfo {
  /** Zero-based index of the marker line. */
  line: number;
  /** Zero-based index of the line holding the item's last text. */
  endLine: number;
  /** Character offsets of the marker within its line. */
  markStart: number;
  markEnd: number;
  markerCol: number;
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
function textColumn(line: string, markEnd: number): number {
  const rest = line.slice(markEnd);
  const endCol = countColumn(line, TAB_SIZE, markEnd);
  const spaces = /^[ \t]*/.exec(rest)![0].length;
  if (spaces === rest.length) return endCol + 1;
  const textCol = countColumn(line, TAB_SIZE, markEnd + spaces);
  return textCol - endCol >= 5 ? endCol + 1 : textCol;
}

function describe(item: SyntaxNode, doc: Text): ItemInfo {
  const mark = item.getChild('ListMark')!;
  const line = doc.lineAt(mark.from);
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
    markerCol: countColumn(line.text, TAB_SIZE, markStart),
    textCol: textColumn(line.text, markEnd),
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

/** The item an indented item nests under: the one above it, or the last of a list directly above its own. */
function previousSibling(item: SyntaxNode): SyntaxNode | null {
  const prev = listItemSiblings(item, 'prev')[0];
  if (prev) return prev;
  const above = item.parent?.prevSibling ?? null;
  return isList(above) ? above.lastChild : null;
}

// ---- Line editing --------------------------------------------------------

interface Lines {
  /** The lines as parsed; never modified. */
  readonly old: readonly string[];
  /** The lines being produced. */
  readonly out: string[];
  readonly doc: Text;
}

/**
 * Adds or removes `delta` columns on the non-blank lines `from..to` of an item
 * whose text started at column `textCol`. Only the whitespace up to that column
 * (the part that sets the nesting) is rewritten, as spaces; anything after it,
 * such as a tab inside a code block, is kept byte for byte.
 */
function shiftLines(lines: Lines, from: number, to: number, delta: number, textCol: number): void {
  if (delta === 0) return;
  for (let i = from; i <= to; i++) {
    const line = lines.old[i];
    if (line.trim() === '') continue;
    const indent = /^[ \t]*/.exec(line)![0];
    let end = 0;
    while (end < indent.length && countColumn(indent.slice(0, end), TAB_SIZE) < textCol) end++;
    const width = countColumn(indent.slice(0, end), TAB_SIZE);
    const newWidth = Math.max(0, width + delta);
    if (newWidth !== width) lines.out[i] = ' '.repeat(newWidth) + line.slice(end);
  }
}

/**
 * Puts an item's marker line at `col` with `marker`, shifting the item's other
 * lines by however far its text column moved. Returns the new text column.
 */
function relocate(lines: Lines, item: ItemInfo, col: number, marker: Marker): number {
  const line = lines.old[item.line];
  const prefix = col === item.markerCol ? line.slice(0, item.markStart) : ' '.repeat(col);
  const text = markerText(marker);
  const newLine = prefix + text + line.slice(item.markEnd);
  lines.out[item.line] = newLine;
  const textCol = textColumn(newLine, prefix.length + text.length);
  shiftLines(lines, item.line + 1, item.endLine, textCol - item.textCol, item.textCol);
  return textCol;
}

/**
 * Renumbers the ordered-list items after `item`: each counts on from the one
 * before it, stopping at the first that wasn't already counting up by one.
 * `oldBase` / `newBase` are the number of the item before, as it was and as it
 * now is.
 */
function renumberAfter(lines: Lines, item: SyntaxNode, oldBase: number, newBase: number): void {
  if (item.parent?.name !== 'OrderedList') return;
  let prevOld = oldBase;
  let prevNew = newBase;
  for (const next of listItemSiblings(item, 'next')) {
    const info = describe(next, lines.doc);
    if (info.marker.number !== prevOld + 1) return;
    prevOld = info.marker.number;
    prevNew += 1;
    relocate(lines, info, info.markerCol, { ...info.marker, number: prevNew });
  }
}

// ---- Single-item moves ---------------------------------------------------

interface Parsed {
  lines: Lines;
  tree: Tree;
}

function parse(text: string): Parsed {
  const old = text.split('\n');
  return {
    lines: { old, out: old.slice(), doc: Text.of(old) },
    tree: markdownLanguage.parser.parse(text),
  };
}

/** The outermost item whose marker is on `line`. */
function itemOnLine(parsed: Parsed, line: number): SyntaxNode | null {
  let found: SyntaxNode | null = null;
  parsed.tree.iterate({
    enter: (ref) => {
      if (found) return false;
      if (ref.name === 'ListItem' && parsed.lines.doc.lineAt(ref.from).number - 1 === line) {
        found = ref.node;
        return false;
      }
      return undefined;
    },
  });
  return found;
}

function indentOne(text: string, line: number): string {
  const parsed = parse(text);
  const item = itemOnLine(parsed, line);
  const prev = item && previousSibling(item);
  if (!item || !prev) return text;
  const { lines } = parsed;
  const info = describe(item, lines.doc);

  const joined = isList(prev.lastChild) ? prev.lastChild.lastChild : null;
  if (joined) {
    const last = describe(joined, lines.doc);
    const marker = last.marker.ordered
      ? { ...last.marker, number: last.marker.number + 1 }
      : last.marker;
    relocate(lines, info, last.markerCol, marker);
  } else {
    const marker = info.marker.ordered ? { ...info.marker, number: 1 } : info.marker;
    relocate(lines, info, describe(prev, lines.doc).textCol, marker);
  }

  const before = listItemSiblings(item, 'prev')[0];
  const newBase = before ? describe(before, lines.doc).marker.number : info.marker.number - 1;
  renumberAfter(lines, item, info.marker.number, newBase);
  return lines.out.join('\n');
}

function outdentOne(text: string, line: number): string {
  const parsed = parse(text);
  const item = itemOnLine(parsed, line);
  const list = item?.parent;
  const parent = list?.parent;
  if (!item || !list || !isList(list) || parent?.name !== 'ListItem') return text;
  const { lines } = parsed;
  const info = describe(item, lines.doc);
  const parentInfo = describe(parent, lines.doc);

  const marker: Marker = parentInfo.marker.ordered
    ? { ...parentInfo.marker, number: parentInfo.marker.number + 1 }
    : parentInfo.marker;
  const textCol = relocate(lines, info, parentInfo.markerCol, marker);
  const delta = textCol - info.textCol;

  // The items below become children of the moved item.
  const rest = listItemSiblings(item, 'next');
  const existing = isList(item.lastChild) ? item.lastChild.lastChild : null;
  const joined = existing ? describe(existing, lines.doc) : null;
  let col = textCol;
  if (joined) col = Math.max(0, joined.markerCol + delta);
  rest.forEach((next, i) => {
    const nextInfo = describe(next, lines.doc);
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
  return lines.out.join('\n');
}

// ---- Selection → items ---------------------------------------------------

/** Marker lines of the top-most list items the ranges touch, ignoring quoted lists. */
function targetLines(parsed: Parsed, ranges: readonly TextRange[]): number[] {
  const { doc } = parsed.lines;
  const touched = new Set<number>();
  for (const { from, to } of ranges) {
    const first = doc.lineAt(from);
    const last = doc.lineAt(to);
    const end = to > from && last.from === to ? last.number - 1 : last.number;
    for (let n = first.number; n <= end; n++) touched.add(n - 1);
  }

  const targets: SyntaxNode[] = [];
  parsed.tree.iterate({
    enter: (ref) => {
      if (ref.name === 'Blockquote') return false;
      if (ref.name !== 'ListItem') return undefined;
      const mark = ref.node.getChild('ListMark');
      const line = mark && doc.lineAt(mark.from);
      if (
        line &&
        touched.has(line.number - 1) &&
        !line.text.slice(0, mark.from - line.from).trim()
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
  moveOne: (text: string, line: number) => string,
): string | null {
  const lines = targetLines(parse(text), ranges);
  if (lines.length === 0) return null;
  let current = text;
  for (const [i, line] of lines.entries()) {
    const next = moveOne(current, line);
    if (i === 0 && next === current) return text;
    current = next;
  }
  return current;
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
