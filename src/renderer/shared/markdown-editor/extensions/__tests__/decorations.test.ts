import { describe, it, expect } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { isCursorNear, buildDecorations, selectionTouches } from '../decorations';

describe('isCursorNear', () => {
  // Element spans positions 5–10 (exclusive end)
  const from = 5;
  const to = 10;

  it('returns true when cursor is inside the element', () => {
    expect(isCursorNear(5, from, to)).toBe(true); // at start
    expect(isCursorNear(7, from, to)).toBe(true); // middle
    expect(isCursorNear(9, from, to)).toBe(true); // at last char
  });

  it('returns true when cursor is at the exclusive end (adjacent after)', () => {
    expect(isCursorNear(10, from, to)).toBe(true);
  });

  it('returns false when cursor is one position before the element', () => {
    // Being at the \n character before an element must NOT reveal its markers.
    expect(isCursorNear(4, from, to)).toBe(false);
  });

  it('returns false when cursor is two or more positions before', () => {
    expect(isCursorNear(3, from, to)).toBe(false);
    expect(isCursorNear(0, from, to)).toBe(false);
  });

  it('returns false when cursor is past the end', () => {
    expect(isCursorNear(11, from, to)).toBe(false);
    expect(isCursorNear(20, from, to)).toBe(false);
  });

  it('handles element at document start (from === 0)', () => {
    expect(isCursorNear(0, 0, 3)).toBe(true);
    expect(isCursorNear(3, 0, 3)).toBe(true);
    expect(isCursorNear(4, 0, 3)).toBe(false);
  });
});

describe('heading line-class decorations', () => {
  // Heading lines get both a Decoration.mark (cm-heading-N) spanning the full heading
  // text AND a Decoration.line (cm-heading-line-N) on the line start. The line-class
  // is what allows CSS to target wiki-link replacement widgets inside the heading,
  // because Decoration.replace widgets are DOM siblings of mark spans — not children —
  // so they cannot inherit font-size from the mark alone.
  function makeState(doc: string) {
    return EditorState.create({
      doc,
      extensions: [markdown({ base: markdownLanguage })],
      selection: { anchor: 0 },
    });
  }

  function collectDecoClasses(state: EditorState): string[] {
    const decos = buildDecorations(state);
    const classes: string[] = [];
    decos.between(0, state.doc.length, (_from, _to, deco) => {
      const spec = deco.spec as Record<string, unknown>;
      if (typeof spec['class'] === 'string') classes.push(spec['class'] as string);
    });
    return classes;
  }

  it('adds cm-heading-line-1 class for an h1 line', () => {
    const state = makeState('# Ancient Research Points [[abc1]]');
    const classes = collectDecoClasses(state);
    expect(classes).toContain('cm-heading-line-1');
  });

  it('adds cm-heading-line-2 class for an h2 line', () => {
    const state = makeState('## Sub-section [[abc1]]');
    const classes = collectDecoClasses(state);
    expect(classes).toContain('cm-heading-line-2');
  });

  it('adds cm-heading-line-3 class for an h3 line', () => {
    const state = makeState('### Detail [[abc1]]');
    const classes = collectDecoClasses(state);
    expect(classes).toContain('cm-heading-line-3');
  });

  it('does NOT add a heading-line class for a plain body line', () => {
    const state = makeState('A plain line with [[abc1]]');
    const classes = collectDecoClasses(state);
    expect(classes.some((c) => c.startsWith('cm-heading-line-'))).toBe(false);
  });

  it('adds both cm-heading-1 mark and cm-heading-line-1 line-class for h1', () => {
    const state = makeState('# Title');
    const classes = collectDecoClasses(state);
    expect(classes).toContain('cm-heading-1');
    expect(classes).toContain('cm-heading-line-1');
  });
});

describe('readonly mode: syntax marks always hidden', () => {
  function makeState(doc: string, cursorPos: number, readOnly: boolean) {
    return EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage }),
        ...(readOnly ? [EditorState.readOnly.of(true)] : []),
      ],
      selection: { anchor: cursorPos },
    });
  }

  it('in editable mode, HeaderMark is revealed when cursor is inside the heading', () => {
    // "# Heading" — HeaderMark is `#` at pos 0; cursor at pos 2 (inside heading)
    const state = makeState('# Heading', 2, false);
    const decos = buildDecorations(state);
    // When cursor is near, HeaderMark should NOT have a replace decoration
    let headerMarkHidden = false;
    decos.between(0, 1, (_from, _to, deco) => {
      if (
        (deco.spec as Record<string, unknown>)['widget'] === undefined &&
        Object.keys(deco.spec as Record<string, unknown>).length === 0
      ) {
        headerMarkHidden = true;
      }
    });
    // In editable mode with cursor near, no replace decoration on the # mark
    expect(headerMarkHidden).toBe(false);
  });

  it('in readonly mode, HeaderMark is always hidden regardless of cursor position', () => {
    // cursor at pos 2 — inside "# Heading"; in editable mode this would reveal the #
    const state = makeState('# Heading', 2, true);
    expect(state.readOnly).toBe(true);
    const decos = buildDecorations(state);
    // In readonly mode, the # mark must be replaced (hidden) at pos 0
    let headerMarkIsReplaced = false;
    decos.between(0, 2, (_from, _to, deco) => {
      // A replace decoration has empty spec (no class, no widget — it just replaces)
      const spec = deco.spec as Record<string, unknown>;
      if (spec['widget'] === undefined && spec['class'] === undefined) {
        headerMarkIsReplaced = true;
      }
    });
    expect(headerMarkIsReplaced).toBe(true);
  });
});

describe('blockquote marks', () => {
  const QUOTE =
    '> something in quotes\n> - list in quotes\n>   - Indeted list in quotes\n>   - asf';

  // Line numbers whose '>' is hidden (a replace decoration starting at the line start).
  function hiddenQuoteMarkLines(doc: string, caret: number): number[] {
    const state = EditorState.create({
      doc,
      selection: { anchor: caret },
      extensions: [markdown({ base: markdownLanguage })],
    });
    const lines: number[] = [];
    buildDecorations(state).between(0, doc.length, (from, _to, deco) => {
      const spec = deco.spec as Record<string, unknown>;
      if (spec['class'] === undefined && spec['widget'] === undefined) {
        lines.push(state.doc.lineAt(from).number);
      }
    });
    return lines;
  }

  it('shows every > of the quote while the caret is on any of its lines', () => {
    const lineEnds = QUOTE.split('\n').map(
      (_, i) =>
        QUOTE.split('\n')
          .slice(0, i + 1)
          .join('\n').length,
    );
    for (const caret of lineEnds) {
      expect(hiddenQuoteMarkLines(QUOTE, caret)).toEqual([]);
    }
  });

  it('hides every > once the caret is outside the quote', () => {
    const doc = `${QUOTE}\n\nafter`;
    expect(hiddenQuoteMarkLines(doc, doc.length)).toEqual([1, 2, 3, 4]);
  });
});

describe('markdown link URL reveal', () => {
  const doc = 'See [a link](https://example.com/long) here and *emph* done';
  const linkFrom = 4;
  const linkTo = doc.indexOf(')') + 1;
  const urlPos = doc.indexOf('https');
  const urlEnd = urlPos + 'https://example.com/long'.length;

  function makeState(
    selection: { anchor: number; head?: number } | EditorSelection,
    readOnly = false,
  ) {
    return EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage }),
        EditorState.allowMultipleSelections.of(true),
        ...(readOnly ? [EditorState.readOnly.of(true)] : []),
      ],
      selection,
    });
  }

  function isHidden(state: EditorState, from: number, to: number): boolean {
    let hidden = false;
    buildDecorations(state).between(from, to, (f, t, deco) => {
      const spec = deco.spec as Record<string, unknown>;
      if (f <= from && t >= to && spec['class'] === undefined && spec['widget'] === undefined) {
        hidden = true;
      }
    });
    return hidden;
  }

  it('link URL is hidden when the caret is outside the link', () => {
    expect(isHidden(makeState({ anchor: doc.length }), urlPos, urlEnd)).toBe(true);
  });

  it('link URL is revealed when the caret is inside the link', () => {
    expect(isHidden(makeState({ anchor: linkFrom + 2 }), urlPos, urlEnd)).toBe(false);
  });

  it('link URL is revealed when a selection overlaps the link without the caret inside it', () => {
    const state = makeState({ anchor: 0, head: linkTo + 3 });
    expect(state.selection.main.head).toBeGreaterThan(linkTo);
    expect(selectionTouches(state, linkFrom, linkTo)).toBe(true);
    expect(isHidden(state, urlPos, urlEnd)).toBe(false);
  });

  it('link URL is revealed when a second cursor touches the link while the main caret is outside', () => {
    const state = makeState(
      EditorSelection.create(
        [EditorSelection.cursor(doc.length), EditorSelection.cursor(linkFrom + 2)],
        0,
      ),
    );
    expect(state.selection.main.head).toBe(doc.length);
    expect(isHidden(state, urlPos, urlEnd)).toBe(false);
  });

  it("link URL is revealed when the caret sits exactly at the link's start or end", () => {
    expect(isHidden(makeState({ anchor: linkFrom }), urlPos, urlEnd)).toBe(false);
    expect(isHidden(makeState({ anchor: linkTo }), urlPos, urlEnd)).toBe(false);
  });

  it('link brackets are hidden and revealed together with the URL', () => {
    const bracketPositions = [linkFrom, doc.indexOf(']'), doc.indexOf('('), linkTo - 1];
    const hiddenMarks = (state: EditorState) =>
      bracketPositions.map((p) => isHidden(state, p, p + 1));
    expect(hiddenMarks(makeState({ anchor: doc.length }))).toEqual([true, true, true, true]);
    expect(hiddenMarks(makeState({ anchor: linkFrom + 2 }))).toEqual([false, false, false, false]);
  });

  it('selectionTouches is false for a selection ending just before the link', () => {
    const state = makeState({ anchor: 0, head: linkFrom - 1 });
    expect(selectionTouches(state, linkFrom, linkTo)).toBe(false);
  });

  it('link URL stays hidden in a read-only editor even with a selection over it', () => {
    const state = makeState({ anchor: 0, head: linkTo + 3 }, true);
    expect(isHidden(state, urlPos, urlEnd)).toBe(true);
  });

  it('emphasis marks still reveal only on caret position', () => {
    const emphFrom = doc.indexOf('*emph*');
    const markHidden = (state: EditorState) => isHidden(state, emphFrom, emphFrom + 1);
    // selection spanning the emphasis but with the caret (head) outside it
    expect(markHidden(makeState({ anchor: emphFrom + 2, head: doc.length }))).toBe(true);
    expect(markHidden(makeState({ anchor: emphFrom + 2 }))).toBe(false);
  });
});
