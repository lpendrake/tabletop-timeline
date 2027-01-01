// @vitest-environment happy-dom
// Required so React's `act()` works correctly in happy-dom.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRef, ReactElement, useLayoutEffect, useState } from 'react';
import type { Root } from 'react-dom/client';
import { createRootWithConfirm } from '../../confirm-dialog/__tests__/create-root-with-confirm';
import { act } from 'react';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { EditorSelection } from '@codemirror/state';
import { MarkdownEditor } from '../markdown-editor';
import { FormatToolbar } from '../format-toolbar';
import { leaveListCommand } from '../commands';
import type { EditorMenuExtraItems } from '../extensions/editor-context-menu';

/** A detectable extension: stamps a data attribute on the content element. */
const probe = (name: string) => EditorView.contentAttributes.of({ 'data-probe': name });
const probeOf = (view: EditorView | null) => view?.contentDOM.getAttribute('data-probe') ?? null;

const showContextMenuMock = vi.fn();

vi.mock('../../context-menu', async () => {
  const actual = await vi.importActual<typeof import('../../context-menu')>('../../context-menu');
  return { ...actual, showContextMenu: (...args: unknown[]) => showContextMenuMock(...args) };
});

let container: HTMLDivElement;
let root: Root;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
}

function teardown() {
  act(() => root.unmount());
  container.remove();
}

function renderEl(el: ReactElement) {
  act(() => root.render(el));
}

// ---------------------------------------------------------------------------
// FormatToolbar — pure React, no CM6 state needed
// ---------------------------------------------------------------------------

describe('FormatToolbar', () => {
  afterEach(teardown);

  it('renders formatting buttons when isEditable is true', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<FormatToolbar viewRef={viewRef} isEditable={true} />);
    expect(container.querySelector('[title="Bold (Ctrl+B)"]')).not.toBeNull();
    expect(container.querySelector('[title="Italic (Ctrl+I)"]')).not.toBeNull();
    expect(container.querySelector('[title="Cycle heading"]')).not.toBeNull();
  });

  it('hides formatting buttons when isEditable is false', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<FormatToolbar viewRef={viewRef} isEditable={false} />);
    expect(container.querySelector('[title="Bold (Ctrl+B)"]')).toBeNull();
  });

  it('renders footerSlot content', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <FormatToolbar
        viewRef={viewRef}
        isEditable={true}
        footerSlot={<button data-testid="meta-btn">Meta</button>}
      />,
    );
    expect(container.querySelector('[data-testid="meta-btn"]')).not.toBeNull();
  });

  it('renders footerSlot even when isEditable is false', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <FormatToolbar
        viewRef={viewRef}
        isEditable={false}
        footerSlot={<span data-testid="mode-btn">Source</span>}
      />,
    );
    expect(container.querySelector('[data-testid="mode-btn"]')).not.toBeNull();
  });

  it('renders formatting buttons AND footerSlot together', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <FormatToolbar
        viewRef={viewRef}
        isEditable={true}
        footerSlot={<button data-testid="slot">Slot</button>}
      />,
    );
    expect(container.querySelector('[title="Bold (Ctrl+B)"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="slot"]')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// MarkdownEditor wrapper
// ---------------------------------------------------------------------------

describe('MarkdownEditor', () => {
  afterEach(teardown);

  it('mounts without crashing with minimal props', () => {
    setup();
    renderEl(<MarkdownEditor content="" onChange={vi.fn()} />);
    expect(container.querySelector('.markdown-editor-container')).not.toBeNull();
  });

  it('populates viewRef on mount', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="hello" onChange={vi.fn()} viewRef={viewRef} />);
    expect(viewRef.current).toBeInstanceOf(EditorView);
  });

  it('clears viewRef on unmount', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="hello" onChange={vi.fn()} viewRef={viewRef} />);
    expect(viewRef.current).toBeInstanceOf(EditorView);
    teardown();
    expect(viewRef.current).toBeNull();
  });

  it('calls onSaveInstance with state + compartment on unmount', () => {
    setup();
    const onSaveInstance = vi.fn();
    renderEl(
      <MarkdownEditor content="test doc" onChange={vi.fn()} onSaveInstance={onSaveInstance} />,
    );
    teardown();
    expect(onSaveInstance).toHaveBeenCalledOnce();
    const [inst] = onSaveInstance.mock.calls[0];
    expect(inst).toHaveProperty('state');
    expect(inst).toHaveProperty('modeCompartment');
  });

  it('restores from savedInstance — doc is preserved', () => {
    setup();
    const onSaveInstance = vi.fn();
    renderEl(
      <MarkdownEditor
        content="original content"
        onChange={vi.fn()}
        onSaveInstance={onSaveInstance}
      />,
    );
    teardown();
    const savedInstance = onSaveInstance.mock.calls[0][0];

    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <MarkdownEditor
        content="original content"
        onChange={vi.fn()}
        savedInstance={savedInstance}
        viewRef={viewRef}
      />,
    );
    expect(viewRef.current?.state.doc.toString()).toBe('original content');
  });

  it('calls onChange when the editor view dispatches a doc change', () => {
    setup();
    const onChange = vi.fn();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="" onChange={onChange} viewRef={viewRef} />);

    act(() => {
      viewRef.current?.dispatch({ changes: { from: 0, to: 0, insert: 'hello' } });
    });

    expect(onChange).toHaveBeenCalledWith('hello');
  });

  it('a new content prop the editor never reported replaces the document', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="ab" onChange={vi.fn()} viewRef={viewRef} />);
    act(() => {
      viewRef.current!.dispatch({ changes: { from: 2, insert: 'c' } });
    });
    renderEl(<MarkdownEditor content="reloaded" onChange={vi.fn()} viewRef={viewRef} />);
    expect(viewRef.current!.state.doc.toString()).toBe('reloaded');
  });

  it('mounts in source mode without crashing', () => {
    setup();
    renderEl(<MarkdownEditor content="# heading" onChange={vi.fn()} isSourceMode={true} />);
    expect(container.querySelector('.markdown-editor-container')).not.toBeNull();
  });

  it('does not crash when optional features are omitted', () => {
    // wikiLinks, imagePaste, dropLink omitted — should mount cleanly
    setup();
    renderEl(<MarkdownEditor content="no extras" onChange={vi.fn()} />);
    expect(container.querySelector('.markdown-editor-container')).not.toBeNull();
  });

  it('contextMenu.extraItems prop is read at open time', () => {
    setup();
    showContextMenuMock.mockClear();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;

    const makeItems =
      (label: string): EditorMenuExtraItems =>
      () => [{ kind: 'action', label, onSelect: () => {} }];

    renderEl(
      <MarkdownEditor
        content="hello"
        onChange={vi.fn()}
        viewRef={viewRef}
        contextMenu={{ extraItems: makeItems('First') }}
      />,
    );

    // Change the prop after mount — the base extension layer is built once,
    // but getExtraItems() should read the latest callback each time it opens.
    renderEl(
      <MarkdownEditor
        content="hello"
        onChange={vi.fn()}
        viewRef={viewRef}
        contextMenu={{ extraItems: makeItems('Second') }}
      />,
    );

    const view = viewRef.current!;
    vi.spyOn(view, 'posAtCoords').mockReturnValue(null);
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 1,
      clientY: 1,
    });
    act(() => {
      view.contentDOM.dispatchEvent(event);
    });

    expect(showContextMenuMock).toHaveBeenCalledTimes(1);
    const items = showContextMenuMock.mock.calls[0][0] as { kind: string; label?: string }[];
    expect(items.some((i) => i.label === 'Second')).toBe(true);
    expect(items.some((i) => i.label === 'First')).toBe(false);
  });

  it('mounts in readOnly mode without onChange and is non-editable', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="read me" readOnly viewRef={viewRef} />);
    expect(container.querySelector('.markdown-editor-container')).not.toBeNull();
    expect(viewRef.current?.state.readOnly).toBe(true);
    expect(viewRef.current?.contentDOM.contentEditable).toBe('false');
  });

  it('does not invoke onChange in readOnly mode when no onChange is supplied', () => {
    setup();
    // Should mount without throwing even with no onChange
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content="static" readOnly viewRef={viewRef} />);
    // EditorState.readOnly blocks user-initiated mutations (keyboard/paste), not
    // programmatic dispatch — so just confirm the readOnly facet is set.
    expect(viewRef.current?.state.readOnly).toBe(true);
  });
});

describe('MarkdownEditor with a host that renders its content back', () => {
  // React's real scheduling, not act(): the race needs a commit and its passive effects to
  // run in separate tasks, as they do in the app.
  const actEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
  let hostRoot: Root | null = null;
  let hostContainer: HTMLDivElement | null = null;

  afterEach(() => {
    hostRoot?.unmount();
    hostContainer?.remove();
    hostRoot = null;
    hostContainer = null;
    globalThis.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
  });

  const waitUntil = async (done: () => boolean): Promise<void> => {
    for (let i = 0; i < 100 && !done(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  it('a keystroke right after an edit made outside a DOM event keeps its text and the caret', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    const typeD = () =>
      viewRef.current!.dispatch({ changes: { from: 3, insert: 'd' }, selection: { anchor: 4 } });
    let typed = false;

    function Host() {
      const [content, setContent] = useState('ab');
      // A keystroke landing after the host commits the edit, before React's later effects run.
      useLayoutEffect(() => {
        if (content === 'abc' && !typed) {
          typed = true;
          queueMicrotask(typeD);
        }
      }, [content]);
      return <MarkdownEditor content={content} onChange={setContent} viewRef={viewRef} />;
    }

    hostContainer = document.createElement('div');
    document.body.appendChild(hostContainer);
    hostRoot = createRootWithConfirm(hostContainer);
    hostRoot.render(<Host />);
    await waitUntil(() => viewRef.current !== null);
    const view = viewRef.current!;

    // An edit from a timer, as when a pick is applied once an async lookup answers.
    setTimeout(() =>
      view.dispatch({ changes: { from: 2, insert: 'c' }, selection: { anchor: 3 } }),
    );
    await waitUntil(() => typed);
    // Let every render and effect the keystroke started settle.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(view.state.doc.toString()).toBe('abcd');
    expect(view.state.selection.main.head).toBe(4);
  });
});

describe('MarkdownEditor liveExtensions', () => {
  afterEach(teardown);

  const newViewRef = () =>
    createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;

  it('liveExtensions are active in live mode and absent in source mode', () => {
    setup();
    const ext = probe('a');
    const viewRef = newViewRef();
    renderEl(<MarkdownEditor content="x" viewRef={viewRef} liveExtensions={ext} />);
    expect(probeOf(viewRef.current)).toBe('a');
    renderEl(<MarkdownEditor content="x" viewRef={viewRef} liveExtensions={ext} isSourceMode />);
    expect(probeOf(viewRef.current)).toBeNull();
  });

  it('a new liveExtensions value reconfigures in place, keeping view, doc, selection and undo history', () => {
    setup();
    const viewRef = newViewRef();
    renderEl(<MarkdownEditor content="abc" viewRef={viewRef} liveExtensions={probe('a')} />);
    const view = viewRef.current!;
    act(() => {
      view.dispatch({ changes: { from: 3, insert: 'd' }, selection: { anchor: 2 } });
    });

    renderEl(<MarkdownEditor content="abcd" viewRef={viewRef} liveExtensions={probe('b')} />);

    expect(viewRef.current).toBe(view);
    expect(probeOf(view)).toBe('b');
    expect(view.state.doc.toString()).toBe('abcd');
    expect(view.state.selection.main.head).toBe(2);
    act(() => {
      undo(view);
    });
    expect(view.state.doc.toString()).toBe('abc');
  });

  it('a value set while in source mode applies on switching to live', () => {
    setup();
    const viewRef = newViewRef();
    renderEl(
      <MarkdownEditor content="x" viewRef={viewRef} liveExtensions={probe('a')} isSourceMode />,
    );
    renderEl(
      <MarkdownEditor content="x" viewRef={viewRef} liveExtensions={probe('b')} isSourceMode />,
    );
    expect(probeOf(viewRef.current)).toBeNull();
    renderEl(<MarkdownEditor content="x" viewRef={viewRef} liveExtensions={probe('b')} />);
    expect(probeOf(viewRef.current)).toBe('b');
  });

  it('after restoring a savedInstance, changing liveExtensions applies', () => {
    setup();
    const onSaveInstance = vi.fn();
    renderEl(
      <MarkdownEditor content="x" onSaveInstance={onSaveInstance} liveExtensions={probe('old')} />,
    );
    teardown();
    const savedInstance = onSaveInstance.mock.calls[0][0];

    setup();
    const viewRef = newViewRef();
    renderEl(
      <MarkdownEditor
        content="x"
        savedInstance={savedInstance}
        viewRef={viewRef}
        liveExtensions={probe('a')}
      />,
    );
    expect(probeOf(viewRef.current)).toBe('a');
    renderEl(
      <MarkdownEditor
        content="x"
        savedInstance={savedInstance}
        viewRef={viewRef}
        liveExtensions={probe('b')}
      />,
    );
    expect(probeOf(viewRef.current)).toBe('b');
  });
});

describe('MarkdownEditor list keys', () => {
  afterEach(teardown);

  function mountList(content: string, props: { readOnly?: boolean } = {}): EditorView {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(<MarkdownEditor content={content} onChange={vi.fn()} viewRef={viewRef} {...props} />);
    const view = viewRef.current!;
    act(() => view.dispatch({ selection: { anchor: content.length } }));
    return view;
  }

  function press(view: EditorView, key: string, shiftKey = false): boolean {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    return runScopeHandlers(view, event, 'editor');
  }

  function type(view: EditorView, text: string): void {
    view.dispatch({ ...view.state.replaceSelection(text), userEvent: 'input.type' });
  }

  const doc = (view: EditorView) => view.state.doc.toString();

  it("Typing the issue's example with Enter, Tab and Shift+Tab produces the expected list", () => {
    const view = mountList('');
    type(view, '1. the first list item is numbered one');
    press(view, 'Enter');
    press(view, 'Tab');
    type(view, 'This item is indented so it shows a 1');
    press(view, 'Enter');
    type(view, 'then a 2');
    press(view, 'Enter');
    press(view, 'Tab', true);
    type(view, "but this one is a 2 since it's de-indented again.");
    press(view, 'Enter');
    type(view, 'then a three');
    press(view, 'Enter');
    press(view, 'Tab');
    type(view, 'then another 1, indented.');
    press(view, 'Enter');
    type(view, 'and so on.');
    expect(doc(view)).toBe(
      [
        '1. the first list item is numbered one',
        '   1. This item is indented so it shows a 1',
        '   2. then a 2',
        "2. but this one is a 2 since it's de-indented again.",
        '3. then a three',
        '   1. then another 1, indented.',
        '   2. and so on.',
      ].join('\n'),
    );
  });

  it('Shift+Tab on a nested item inside a quote changes only that line', () => {
    const view = mountList('');
    type(view, '> something in quotes');
    press(view, 'Enter');
    type(view, '- list in quotes');
    press(view, 'Enter');
    press(view, 'Tab');
    type(view, 'Indeted list in quotes');
    press(view, 'Enter');
    type(view, 'asf');
    expect(doc(view)).toBe(
      '> something in quotes\n> - list in quotes\n>   - Indeted list in quotes\n>   - asf',
    );
    press(view, 'Tab', true);
    expect(doc(view)).toBe(
      '> something in quotes\n> - list in quotes\n>   - Indeted list in quotes\n> - asf',
    );
  });

  it('Tab nests a list item and the caret stays after the same text', () => {
    const view = mountList('1. a\n2. b');
    expect(press(view, 'Tab')).toBe(true);
    expect(doc(view)).toBe('1. a\n   1. b');
    expect(view.state.selection.main.head).toBe(doc(view).length);
  });

  it('Tab on a plain paragraph line still indents it by two spaces', () => {
    const view = mountList('hello');
    press(view, 'Tab');
    expect(doc(view)).toBe('  hello');
  });

  it('One undo restores the list as it was before Tab', () => {
    const view = mountList('1. a\n2. b\n3. c');
    // An unfocused view never writes the DOM selection, which happy-dom reports back mid-update.
    view.contentDOM.blur();
    act(() => view.dispatch({ selection: { anchor: 8, head: 13 } }));
    press(view, 'Tab');
    expect(doc(view)).toBe('1. a\n   1. b\n   2. c');
    act(() => {
      undo(view);
    });
    expect(doc(view)).toBe('1. a\n2. b\n3. c');
  });

  it('A read-only editor leaves a list item alone on Tab', () => {
    const view = mountList('1. a\n2. b', { readOnly: true });
    press(view, 'Tab');
    expect(doc(view)).toBe('1. a\n2. b');
  });

  it('Enter on an empty second nested item steps out to the parent level instead of adding a blank line', () => {
    const view = mountList('1. a\n   1. b\n   2. ');
    press(view, 'Enter');
    expect(doc(view)).toBe('1. a\n   1. b\n2. ');
  });

  it('Enter on an empty last item leaves the list with a blank line and the caret on the new empty line', () => {
    const view = mountList('1. a\n2. ');
    press(view, 'Enter');
    expect(doc(view)).toBe('1. a\n\n');
    expect(view.state.selection.main.head).toBe(doc(view).length);
  });

  it('Pressing Enter twice at the end of a bulleted list leaves the list, and typing starts a new paragraph', () => {
    const view = mountList('');
    type(view, '- a');
    press(view, 'Enter');
    press(view, 'Enter');
    type(view, 'Next paragraph');
    expect(doc(view)).toBe('- a\n\nNext paragraph');
  });

  it('Tab on a quoted list item in the editor nests it', () => {
    const view = mountList('> 1. a\n> 2. b');
    expect(press(view, 'Tab')).toBe(true);
    expect(doc(view)).toBe('> 1. a\n>    1. b');
    expect(view.state.selection.main.head).toBe(doc(view).length);
    press(view, 'Tab', true);
    expect(doc(view)).toBe('> 1. a\n> 2. b');
  });

  it('Enter twice at the end of a quoted list leaves the list and stays in the quote', () => {
    const view = mountList('');
    type(view, '> 1. a');
    press(view, 'Enter');
    expect(doc(view)).toBe('> 1. a\n> 2. ');
    press(view, 'Enter');
    expect(doc(view)).toBe('> 1. a\n>\n> ');
    expect(view.state.selection.main.head).toBe(doc(view).length);
    type(view, 'Next paragraph');
    expect(doc(view)).toBe('> 1. a\n>\n> Next paragraph');
  });

  it('Enter at the end of an item in a tightly packed list never adds a blank line', () => {
    const view = mountList('- a\n- b');
    press(view, 'Enter');
    type(view, 'c');
    expect(doc(view)).toBe('- a\n- b\n- c');
  });

  it('Enter on an empty middle item puts the caret on its own line between the two halves', () => {
    const view = mountList('1. a\n2. \n3. c');
    view.contentDOM.blur();
    act(() => view.dispatch({ selection: { anchor: 8 } }));
    press(view, 'Enter');
    expect(doc(view)).toBe('1. a\n\n\n\n2. c');
    expect(view.state.selection.main.head).toBe(6);
  });

  it('One undo after leaving a list brings the empty item back', () => {
    const view = mountList('1. a\n2. ');
    press(view, 'Enter');
    act(() => {
      undo(view);
    });
    expect(doc(view)).toBe('1. a\n2. ');
    expect(view.state.selection.main.head).toBe(8);
  });

  it('Enter falls through to the normal behaviour when read-only, with several carets, or with a selection', () => {
    const readOnly = mountList('1. a\n2. ', { readOnly: true });
    expect(leaveListCommand(readOnly)).toBe(false);
    expect(doc(readOnly)).toBe('1. a\n2. ');
    teardown();

    const several = mountList('- a\n- ');
    several.contentDOM.blur();
    act(() =>
      several.dispatch({
        selection: EditorSelection.create([EditorSelection.cursor(3), EditorSelection.cursor(6)]),
      }),
    );
    expect(leaveListCommand(several)).toBe(false);
    expect(doc(several)).toBe('- a\n- ');
    teardown();

    const selected = mountList('- a\n- ');
    selected.contentDOM.blur();
    act(() => selected.dispatch({ selection: { anchor: 1, head: 6 } }));
    expect(leaveListCommand(selected)).toBe(false);
    expect(doc(selected)).toBe('- a\n- ');
  });

  it('Backspace at the end of a wiki link still steps into the link instead of deleting its bracket', () => {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <MarkdownEditor content="see [[abc1]]" wikiLinks={{}} onChange={vi.fn()} viewRef={viewRef} />,
    );
    const view = viewRef.current!;
    act(() => view.dispatch({ selection: { anchor: 12 } }));
    expect(press(view, 'Backspace')).toBe(true);
    expect(doc(view)).toBe('see [[abc1]]');
    expect(view.state.selection.main.head).toBe(6);
  });

  it('Backspace right after a list marker still removes the marker', () => {
    const view = mountList('- ');
    press(view, 'Backspace');
    expect(doc(view)).toBe('');
  });
});

describe('MarkdownEditor list buttons', () => {
  afterEach(teardown);

  /** Mounts the editor with its toolbar on `content`, the caret at `caret`; returns the view. */
  function mountWithToolbar(content: string, caret: number): EditorView {
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <>
        <MarkdownEditor content={content} onChange={vi.fn()} viewRef={viewRef} />
        <FormatToolbar viewRef={viewRef} isEditable={true} />
      </>,
    );
    const view = viewRef.current!;
    // An unfocused view never writes the DOM selection, which happy-dom reports back mid-update.
    view.contentDOM.blur();
    act(() => view.dispatch({ selection: { anchor: caret } }));
    return view;
  }

  const click = (title: string) =>
    act(() => container.querySelector<HTMLButtonElement>(`[title="${title}"]`)!.click());

  /** The document after pressing a list button with the caret at `caret`. */
  function afterButton(title: string, content: string, caret: number): string {
    const view = mountWithToolbar(content, caret);
    click(title);
    const result = view.state.doc.toString();
    teardown();
    return result;
  }

  /** The document after Backspace with the caret at `caret`, straight after a list marker. */
  function afterBackspace(content: string, caret: number): string {
    const view = mountWithToolbar(content, caret);
    runScopeHandlers(
      view,
      new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }),
      'editor',
    );
    const result = view.state.doc.toString();
    teardown();
    return result;
  }

  it("The toolbar's numbered-list button on a nested bullet numbers it 1 at the same indentation", () => {
    const content = '1. a\n   - b';
    expect(afterButton('Ordered list', content, content.length)).toBe('1. a\n   1. b');
  });

  it('Removing a marker with the list button gives the same text as Backspace right after the marker', () => {
    const nested = '1. a\n   1. b';
    const nestedCaret = nested.indexOf('b');
    expect(afterButton('Ordered list', nested, nested.length)).toBe(
      afterBackspace(nested, nestedCaret),
    );

    const bullets = '- a\n- b\n- c';
    const bulletCaret = bullets.indexOf('b');
    expect(afterButton('Bullet list', bullets, bulletCaret)).toBe(
      afterBackspace(bullets, bulletCaret),
    );

    // Backspace leaves the numbers below alone; the button also counts them on.
    const numbers = '1. a\n2. b\n3. c';
    const numberCaret = numbers.indexOf('b');
    const button = afterButton('Ordered list', numbers, numberCaret);
    const backspace = afterBackspace(numbers, numberCaret);
    expect(button).toBe('1. a\n   b\n2. c');
    expect(button.split('\n').slice(0, 2)).toEqual(backspace.split('\n').slice(0, 2));
  });
});

describe('MarkdownEditor web links', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    teardown();
  });

  it("MarkdownEditor's Ctrl+click on a web link asks for confirmation before opening", async () => {
    const openExternal = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('fsApi', { openExternal });
    setup();
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    renderEl(
      <MarkdownEditor content="[A](https://a.com/page)" onChange={vi.fn()} viewRef={viewRef} />,
    );
    const view = viewRef.current!;
    // happy-dom has no layout, so resolve the click to a position inside the link label.
    vi.spyOn(view, 'posAtCoords').mockReturnValue(3);
    const label = document.createElement('span');
    label.className = 'cm-md-link';
    view.contentDOM.appendChild(label);
    act(() => {
      label.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
      );
    });

    expect(openExternal).not.toHaveBeenCalled();
    const dialog = document.querySelector('.confirm-dialog-panel');
    expect(dialog?.textContent).toContain('Open link in your browser?');
    expect(dialog?.textContent).toContain('https://a.com/page');

    const openButton = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Open link',
    )!;
    await act(async () => {
      openButton.click();
    });
    expect(openExternal).toHaveBeenCalledWith('https://a.com/page');
  });
});
