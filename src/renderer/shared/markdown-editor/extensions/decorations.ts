/*
 * Portions of this code are derived from atomic-editor (MIT) by kenforthewin
 */

import { RangeSet, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';

export function markdownDecorations(): Extension {
  return StateField.define<DecorationSet>({
    create(state) {
      return buildDecorations(state);
    },
    update(value, transaction) {
      if (transaction.docChanged || transaction.selection) {
        return buildDecorations(transaction.state);
      }
      return value.map(transaction.changes);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}

/**
 * Returns true when cursorHead is inside [from, to] (inclusive on both ends).
 * Used to decide whether to reveal hidden syntax markers near the cursor.
 * The check is strict: being at the \n before an element does NOT count as near.
 */
export function isCursorNear(cursorHead: number, from: number, to: number): boolean {
  return cursorHead >= from && cursorHead <= to;
}

/**
 * Returns true when any selection range overlaps or touches [from, to] (inclusive on both ends).
 * A caret is an empty range, so this is a superset of isCursorNear for the caret.
 */
export function selectionTouches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

function outermostBlockquote(mark: SyntaxNode): SyntaxNode {
  let quote = mark;
  for (let ancestor = mark.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.name === 'Blockquote') quote = ancestor;
  }
  return quote;
}

export function buildDecorations(state: EditorState): DecorationSet {
  const selection = state.selection.main;
  const cursorHead = selection.head;
  const decorations: { from: number; to: number; decoration: Decoration }[] = [];

  syntaxTree(state).iterate({
    enter: (node) => {
      const parent = node.node.parent;
      const parentName = parent?.name ?? '';
      // For marks: reveal when cursor is near the containing element (parent), not just anywhere on the line.
      // In readonly mode the cursor position is irrelevant — always render the polished view.
      const parentFrom = parent?.from ?? node.from;
      const parentTo = parent?.to ?? node.to;
      const nearCursor = !state.readOnly && isCursorNear(cursorHead, parentFrom, parentTo);

      // Headings — always styled; mark hidden unless cursor is on this heading
      if (node.name === 'HeaderMark') {
        if (!nearCursor) {
          // Also hide the space that follows the # mark to avoid visual indent
          const hasTrailingSpace = state.doc.sliceString(node.to, node.to + 1) === ' ';
          const replaceTo = node.to + (hasTrailingSpace ? 1 : 0);
          decorations.push({ from: node.from, to: replaceTo, decoration: Decoration.replace({}) });
        }
      }
      if (node.name.startsWith('ATXHeading')) {
        const level = parseInt(node.name.slice(10));
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: `cm-heading-${level}` }),
        });
        // Add a line-class so that replacement widgets (e.g. wiki-link widgets) inside
        // a heading line can inherit the heading font-size via CSS descendant selectors.
        // Decoration.mark spans don't wrap replace-widgets in the DOM, but Decoration.line
        // adds a class to the .cm-line element which wraps all inline content including widgets.
        const lineFrom = state.doc.lineAt(node.from).from;
        decorations.push({
          from: lineFrom,
          to: lineFrom,
          decoration: Decoration.line({ class: `cm-heading-line-${level}` }),
        });
      }

      // Emphasis / Strong — marks hidden unless cursor is inside the span
      if (node.name === 'EmphasisMark' || node.name === 'StrongEmphasisMark') {
        if (!nearCursor) {
          decorations.push({ from: node.from, to: node.to, decoration: Decoration.replace({}) });
        }
      }

      // Lists
      if (node.name === 'ListMark') {
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: 'cm-list-mark' }),
        });
      }

      // Inline code — always styled; backticks hidden unless cursor is inside the span
      if (node.name === 'InlineCode') {
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: 'cm-inline-code' }),
        });
      }
      if (node.name === 'CodeMark' && parentName === 'InlineCode') {
        if (!nearCursor) {
          decorations.push({ from: node.from, to: node.to, decoration: Decoration.replace({}) });
        }
      }

      // Strikethrough (GFM) — always styled; marks hidden unless cursor is inside the span
      if (node.name === 'Strikethrough') {
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: 'cm-strikethrough' }),
        });
      }
      if (node.name === 'StrikethroughMark') {
        if (!nearCursor) {
          decorations.push({ from: node.from, to: node.to, decoration: Decoration.replace({}) });
        }
      }

      // Blockquote — left-border styling on every line; '>' hidden unless cursor is in the block
      if (node.name === 'Blockquote') {
        const startLine = state.doc.lineAt(node.from);
        const endLine = state.doc.lineAt(node.to);
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          const lineFrom = state.doc.line(ln).from;
          decorations.push({
            from: lineFrom,
            to: lineFrom,
            decoration: Decoration.line({ class: 'cm-blockquote' }),
          });
        }
      }
      if (node.name === 'QuoteMark') {
        // Every '>' of a quote shows or hides together: Lezer parents a QuoteMark to the innermost
        // block on its line (a list item, paragraph...), which would reveal marks line by line.
        const quote = outermostBlockquote(node.node);
        if (!state.readOnly && isCursorNear(cursorHead, quote.from, quote.to)) {
          decorations.push({
            from: node.from,
            to: node.to,
            decoration: Decoration.mark({ class: 'cm-blockquote-mark' }),
          });
        } else {
          // Hide '>' and the single space that follows it
          const hasTrailingSpace = state.doc.sliceString(node.to, node.to + 1) === ' ';
          const replaceTo = node.to + (hasTrailingSpace ? 1 : 0);
          decorations.push({ from: node.from, to: replaceTo, decoration: Decoration.replace({}) });
        }
      }

      // Tables — distinct line styles for header, separator, and data rows
      if (node.name === 'TableHeader') {
        const line = state.doc.lineAt(node.from);
        decorations.push({
          from: line.from,
          to: line.from,
          decoration: Decoration.line({ class: 'cm-table-header' }),
        });
      }
      if (node.name === 'TableDelimiter' && parentName === 'Table') {
        // The full '| --- |' separator row (pipes within cells also use TableDelimiter,
        // but their parent is TableHeader/TableRow, not Table itself)
        const line = state.doc.lineAt(node.from);
        decorations.push({
          from: line.from,
          to: line.from,
          decoration: Decoration.line({ class: 'cm-table-sep' }),
        });
      }
      if (node.name === 'TableRow') {
        const line = state.doc.lineAt(node.from);
        decorations.push({
          from: line.from,
          to: line.from,
          decoration: Decoration.line({ class: 'cm-table-row' }),
        });
      }

      // Fenced code — Decoration.line for full-width background (mark would hug text width per line)
      if (node.name === 'FencedCode') {
        const startLine = state.doc.lineAt(node.from);
        const endLine = state.doc.lineAt(node.to);
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          const lineStart = state.doc.line(ln).from;
          decorations.push({
            from: lineStart,
            to: lineStart,
            decoration: Decoration.line({ class: 'cm-fenced-code' }),
          });
        }
      }
      if (node.name === 'CodeMark' && parentName === 'FencedCode') {
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: 'cm-code-fence-mark' }),
        });
      }

      // Markdown links — always styled; brackets/URL hidden unless the caret or a selection touches the span.
      // Skip Link nodes that are the inner part of a wiki-link [[...]] — the character
      // immediately before a wiki-link's inner Link is '[', distinguishing it from a real
      // markdown link. Return false to also skip the node's children (LinkMark, URL, etc.)
      // so they don't conflict with the Decoration.replace applied by the wiki-link extension.
      if (node.name === 'Link') {
        const charBefore = node.from > 0 ? state.doc.sliceString(node.from - 1, node.from) : '';
        if (charBefore === '[') return false;
        decorations.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: 'cm-md-link' }),
        });
      }
      if ((node.name === 'LinkMark' || node.name === 'URL') && parentName === 'Link') {
        const revealed = !state.readOnly && selectionTouches(state, parentFrom, parentTo);
        if (!revealed) {
          decorations.push({ from: node.from, to: node.to, decoration: Decoration.replace({}) });
        }
      }
    },
  });

  const ranges = decorations
    .filter((d) => d.from <= d.to)
    .map((d) => d.decoration.range(d.from, d.to));

  return RangeSet.of(ranges, true);
}
