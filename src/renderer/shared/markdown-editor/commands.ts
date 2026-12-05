/**
 * CM6 command wrappers for the pure markdown toggle / insert functions.
 *
 * Each exported `Command` function:
 *   1. Reads the doc text and selection from the EditorView.
 *   2. Calls the corresponding pure function.
 *   3. Dispatches only the minimal changed range (not a full-doc replacement).
 *   4. Returns true (always handles the event) — except the list shift commands
 *      (`indentListItemCommand` / `outdentListItemCommand`), which return false
 *      when no list item is selected or the editor is read-only so the next
 *      Tab binding can run. `leaveListCommand` likewise returns false when
 *      the editor is read-only, the selection is not a single caret, or the
 *      caret is not on an empty top-level list item (one inside a `>` quote
 *      counts), so lang-markdown's Enter runs.
 *
 * `formattingKeymap` is an Extension ready to drop into MarkdownEditor's base
 * extensions. The FormatToolbar calls the same Command functions directly
 * against a forwarded EditorView ref.
 */

import { syntaxTree } from '@codemirror/language';
import { type ChangeSpec, type EditorState, type Extension } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { type Command, EditorView, keymap } from '@codemirror/view';
import {
  toggleBold,
  toggleItalic,
  toggleCode,
  toggleStrike,
} from './domain/markdown/toggle-inline';
import {
  toggleHeading,
  toggleBlockquote,
  toggleHeadingLevel,
} from './domain/markdown/toggle-block';
import {
  linkTemplate,
  imageTemplate,
  tableTemplate,
  codeBlockTemplate,
} from './domain/markdown/insert-templates';
import type { TemplateResult } from './domain/markdown/insert-templates';
import {
  indentListItems,
  leaveList,
  outdentListItems,
  toggleBulletList,
  toggleOrderedList,
  type TextRange,
} from './domain/markdown/lists';

// ---- Helpers -------------------------------------------------------------

/**
 * Computes the minimal single-range change between two strings.
 * Avoids replacing the full document on every format operation.
 */
function minimalChange(oldText: string, newText: string) {
  let from = 0;
  while (from < oldText.length && from < newText.length && oldText[from] === newText[from]) {
    from++;
  }
  let oldTo = oldText.length;
  let newTo = newText.length;
  while (oldTo > from && newTo > from && oldText[oldTo - 1] === newText[newTo - 1]) {
    oldTo--;
    newTo--;
  }
  return { from, to: oldTo, insert: newText.slice(from, newTo) };
}

/** One minimal change per differing line, for two texts with the same number of lines. */
function lineChanges(oldText: string, newText: string): ChangeSpec[] {
  const newLines = newText.split('\n');
  const changes: ChangeSpec[] = [];
  let lineStart = 0;
  oldText.split('\n').forEach((oldLine, i) => {
    if (oldLine !== newLines[i]) {
      const change = minimalChange(oldLine, newLines[i]);
      changes.push({
        from: lineStart + change.from,
        to: lineStart + change.to,
        insert: change.insert,
      });
    }
    lineStart += oldLine.length + 1;
  });
  return changes;
}

type FormatFn = (
  text: string,
  from: number,
  to: number,
) => { text: string; from: number; to: number };

function makeToggleCommand(fn: FormatFn): Command {
  return (view: EditorView) => {
    const text = view.state.doc.toString();
    const { from, to } = view.state.selection.main;
    const result = fn(text, from, to);
    const change = minimalChange(text, result.text);
    view.dispatch({
      changes: change,
      selection: { anchor: result.from, head: result.to },
      userEvent: 'input.format',
    });
    return true;
  };
}

function makeInsertCommand(templateFn: () => TemplateResult): Command {
  return (view: EditorView) => {
    const pos = view.state.selection.main.head;
    const { insert, selectFrom, selectTo } = templateFn();
    view.dispatch({
      changes: { from: pos, to: pos, insert },
      selection: { anchor: pos + selectFrom, head: pos + selectTo },
      userEvent: 'input.format',
    });
    return true;
  };
}

type ListShiftFn = (text: string, ranges: readonly TextRange[]) => string | null;

/** Tab / Shift+Tab on list items. False (so plain indentation runs) when no list item is selected. */
function makeListShiftCommand(shift: ListShiftFn, userEvent: string): Command {
  return (view: EditorView) => {
    if (view.state.readOnly) return false;
    const text = view.state.doc.toString();
    const result = shift(text, view.state.selection.ranges);
    if (result === null) return false;
    if (result === text) return true;
    view.dispatch({ changes: lineChanges(text, result), userEvent, scrollIntoView: true });
    return true;
  };
}

/** Whether the syntax tree has a list item around `pos`, the way lang-markdown's Enter looks for one. */
function inListItem(state: EditorState, pos: number): boolean {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
    node;
    node = node.parent
  ) {
    if (node.name === 'ListItem') return true;
  }
  return false;
}

/**
 * Enter on an empty top-level list item: leaves the list, with the caret on an
 * empty line and a blank line on each side that has text next to it.
 */
export const leaveListCommand: Command = (view: EditorView) => {
  const { state } = view;
  if (state.readOnly || state.selection.ranges.length > 1 || !state.selection.main.empty) {
    return false;
  }
  const pos = state.selection.main.head;
  if (!inListItem(state, pos)) return false;
  const text = state.doc.toString();
  const result = leaveList(text, pos);
  if (result === null) return false;
  view.dispatch({
    changes: minimalChange(text, result.text),
    selection: { anchor: result.caret },
    userEvent: 'input',
    scrollIntoView: true,
  });
  return true;
};

// ---- Inline commands -----------------------------------------------------

export const boldCommand = makeToggleCommand(toggleBold);
export const italicCommand = makeToggleCommand(toggleItalic);
export const codeCommand = makeToggleCommand(toggleCode);
export const strikeCommand = makeToggleCommand(toggleStrike);

// ---- Block commands ------------------------------------------------------

export const headingCommand = makeToggleCommand(toggleHeading);
export const bulletListCommand = makeToggleCommand(toggleBulletList);
export const orderedListCommand = makeToggleCommand(toggleOrderedList);
export const blockquoteCommand = makeToggleCommand(toggleBlockquote);

/** Discrete (non-cycling) heading-level toggles, for menu items that target a specific level. */
function makeToggleHeadingLevelCommand(level: 1 | 2 | 3): Command {
  return makeToggleCommand((text, from, to) => toggleHeadingLevel(text, from, to, level));
}

export const toggleHeadingLevel1Command = makeToggleHeadingLevelCommand(1);
export const toggleHeadingLevel2Command = makeToggleHeadingLevelCommand(2);
export const toggleHeadingLevel3Command = makeToggleHeadingLevelCommand(3);

/** Nests the selected list items under the item above (Tab). */
export const indentListItemCommand = makeListShiftCommand(indentListItems, 'input.indent');
/** Moves the selected nested list items out to follow their parent (Shift+Tab). */
export const outdentListItemCommand = makeListShiftCommand(outdentListItems, 'delete.dedent');

// ---- Insert commands -----------------------------------------------------

/** Link insert: if text is selected, use it as the label and place cursor on the url placeholder.
 *  If no selection, insert the full template with "label" selected for immediate typing. */
export const insertLinkCommand: Command = (view: EditorView) => {
  const { from, to } = view.state.selection.main;
  const selected = from < to ? view.state.doc.sliceString(from, to) : '';
  if (selected) {
    const insert = `[${selected}](url)`;
    const urlOffset = 1 + selected.length + 2; // after '[selected]('
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + urlOffset, head: from + urlOffset + 3 },
      userEvent: 'input.format',
    });
  } else {
    const { insert, selectFrom, selectTo } = linkTemplate();
    view.dispatch({
      changes: { from, to: from, insert },
      selection: { anchor: from + selectFrom, head: from + selectTo },
      userEvent: 'input.format',
    });
  }
  return true;
};
export const insertImageCommand = makeInsertCommand(imageTemplate);
export const insertTableCommand = makeInsertCommand(tableTemplate);
export const insertCodeBlockCommand = makeInsertCommand(() => codeBlockTemplate());

// ---- Keymap extension ----------------------------------------------------

export const formattingKeymap: Extension = keymap.of([
  { key: 'Ctrl-b', mac: 'Cmd-b', run: boldCommand },
  { key: 'Ctrl-i', mac: 'Cmd-i', run: italicCommand },
  { key: 'Ctrl-`', run: codeCommand },
  { key: 'Ctrl-Shift-s', mac: 'Cmd-Shift-s', run: strikeCommand },
  { key: 'Ctrl-Shift-8', mac: 'Cmd-Shift-8', run: bulletListCommand },
  { key: 'Ctrl-Shift-7', mac: 'Cmd-Shift-7', run: orderedListCommand },
  { key: 'Ctrl-Shift-.', mac: 'Cmd-Shift-.', run: blockquoteCommand },
]);
