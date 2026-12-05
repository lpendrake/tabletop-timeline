// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { act } from 'react';
import type { EntityIndexDelta } from '../../../types/global';

vi.mock('../show', () => ({ showPeek: vi.fn() }));
vi.mock('../resolve', () => ({ resolvePeekTarget: vi.fn() }));

import { showPeek } from '../show';
import { resolvePeekTarget } from '../resolve';
import { initPeek, teardownPeek, openFromWikiLink, closeFromWikiLink } from '../stack';
import { registerConfirmDialogOpen } from '../../shared/confirm-dialog/confirm-dialog-presence';
import { registerContextMenuOpen } from '../../shared/context-menu';
import { ContextMenu } from '../../shared/context-menu/context-menu';
import type { ShowPeekOptions, PeekHandle } from '../show';

const mockShowPeek = vi.mocked(showPeek);
const mockResolvePeekTarget = vi.mocked(resolvePeekTarget);

interface FakeHandle {
  pin: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  updateLabels: ReturnType<typeof vi.fn>;
  readonly el: HTMLDivElement;
  _el: HTMLDivElement;
  path: string;
  capturedOnPin?: () => void;
  capturedOnClose?: () => void;
}

function makeFakeHandle(path: string): FakeHandle {
  const el = document.createElement('div') as HTMLDivElement;
  el.className = 'peek-window';
  document.body.appendChild(el);
  return {
    pin: vi.fn(),
    close: vi.fn(),
    updateLabels: vi.fn(),
    get el() {
      return el;
    },
    _el: el,
    path,
  };
}

function makeLinkEl(noteId = 'abc123') {
  const span = document.createElement('span');
  span.className = 'cm-note-link';
  span.dataset.noteId = noteId;
  document.body.appendChild(span);
  return span;
}

function hover(target: Element, relatedTarget: Element | null = null) {
  target.dispatchEvent(
    new MouseEvent('mouseover', { bubbles: true, cancelable: true, relatedTarget }),
  );
}

function unhover(target: Element, relatedTarget: Element | null = null) {
  target.dispatchEvent(
    new MouseEvent('mouseout', { bubbles: true, cancelable: true, relatedTarget }),
  );
}

function pressKey(key: string) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  const stopSpy = vi.spyOn(e, 'stopImmediatePropagation');
  window.dispatchEvent(e);
  return stopSpy;
}

// Configures showPeek to return a fresh fake handle and captures onPin/onClose
let capturedCalls: Array<{ opts: ShowPeekOptions; handle: FakeHandle }> = [];

function setupMock(path = 'notes/foo.md') {
  const handle = makeFakeHandle(path);
  mockShowPeek.mockImplementationOnce((opts) => {
    handle.capturedOnPin = opts.onPin;
    handle.capturedOnClose = opts.onClose;
    capturedCalls.push({ opts, handle });
    return handle as unknown as PeekHandle;
  });
  return handle;
}

let capturedDeltaCallback: ((delta: EntityIndexDelta) => void) | null = null;

beforeEach(() => {
  vi.resetAllMocks(); // clears call history AND queued implementations/returnValues
  capturedCalls = [];
  capturedDeltaCallback = null;
  vi.useFakeTimers();
  // stack.ts calls window.fsApi.onEntityDelta in initPeek; provide a stub that captures the callback
  Object.assign(window, {
    fsApi: {
      onEntityDelta: vi.fn((cb: (delta: EntityIndexDelta) => void) => {
        capturedDeltaCallback = cb;
        return vi.fn(); // unsub
      }),
    },
  });
  mockResolvePeekTarget.mockReturnValue({ path: 'notes/foo.md' });
  initPeek({ fetcher: vi.fn(), getEntityIndex: () => [] });
});

afterEach(() => {
  teardownPeek();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('isLive/handleOver tolerate non-Element targets', () => {
  it('a mouseover whose target is not an Element does not throw', () => {
    // Dispatching directly on `document` gives it a Document target, not an
    // Element — `handleOver`'s `.closest` call must not choke on that.
    expect(() => hover(document as unknown as Element)).not.toThrow();
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('a mouseout whose relatedTarget is not an Element does not throw', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    expect(() => unhover(link, document as unknown as Element)).not.toThrow();
    vi.advanceTimersByTime(250);
    expect(handle.close).toHaveBeenCalled();
  });
});

describe('open delay', () => {
  it('does not open before 150ms', () => {
    setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(149);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('opens after 150ms', () => {
    setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);
    expect(mockShowPeek).toHaveBeenCalledTimes(1);
    expect(capturedCalls[0].opts).toMatchObject({
      linkInfo: { path: 'notes/foo.md' },
      stackDepth: 0,
    });
  });

  it('does not open when link does not resolve', () => {
    mockResolvePeekTarget.mockReturnValueOnce(null);
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('does not open for non-link elements', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    hover(div);
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });
});

describe('depth calculation', () => {
  it('opens at depth 0 when link is in page flow', () => {
    setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);
    expect(capturedCalls[0].opts.stackDepth).toBe(0);
  });

  it('opens at depth 1 when link is inside a depth-0 peek window', () => {
    // Build depth-0 window
    const handle0 = setupMock('notes/a.md');
    mockResolvePeekTarget.mockReturnValueOnce({ path: 'notes/a.md' });
    const link0 = makeLinkEl('id0');
    hover(link0);
    vi.advanceTimersByTime(150);

    // Nested link inside the depth-0 window
    mockResolvePeekTarget.mockReturnValueOnce({ path: 'notes/b.md' });
    setupMock('notes/b.md');
    const link1 = makeLinkEl('id1');
    handle0._el.appendChild(link1);
    hover(link1);
    vi.advanceTimersByTime(150);

    expect(capturedCalls[1].opts.stackDepth).toBe(1);
  });
});

describe('same-path idempotency', () => {
  it('does not call showPeek again for same path at same depth', () => {
    setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);
    expect(mockShowPeek).toHaveBeenCalledTimes(1);

    // Re-hover same link (same path, same depth 0)
    hover(link);
    vi.advanceTimersByTime(150);
    expect(mockShowPeek).toHaveBeenCalledTimes(1);
  });

  it('prunes deeper windows when re-hovering a shallower same-path link', () => {
    // Open depth-0 window A
    mockResolvePeekTarget.mockReturnValue({ path: 'notes/a.md' });
    const handleA = setupMock('notes/a.md');
    const linkA = makeLinkEl('idA');
    hover(linkA);
    vi.advanceTimersByTime(150);

    // Open depth-1 window B (from inside A's window)
    mockResolvePeekTarget.mockReturnValue({ path: 'notes/b.md' });
    const handleB = setupMock('notes/b.md');
    const linkB = makeLinkEl('idB');
    handleA._el.appendChild(linkB);
    hover(linkB);
    vi.advanceTimersByTime(150);
    expect(mockShowPeek).toHaveBeenCalledTimes(2);

    // Re-hover linkA at depth 0 — same path 'notes/a.md', should prune B
    mockResolvePeekTarget.mockReturnValue({ path: 'notes/a.md' });
    hover(linkA);
    vi.advanceTimersByTime(150);
    expect(handleB.close).toHaveBeenCalled();
    expect(mockShowPeek).toHaveBeenCalledTimes(2); // no new window
  });
});

describe('close delay', () => {
  it('starts 250ms close timer when mousing to a non-live element', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    unhover(link, document.body);
    vi.advanceTimersByTime(249);
    expect(handle.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handle.close).toHaveBeenCalled();
  });

  it('cancels close timer when mouse enters a peek window', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // Start close timer
    unhover(link, document.body);

    // Before it fires, hover into the peek window
    const peekWin = handle._el;
    hover(peekWin);

    vi.advanceTimersByTime(300);
    expect(handle.close).not.toHaveBeenCalled();
  });

  it('cancels open timer on mouseout', () => {
    const link = makeLinkEl();
    hover(link);
    // mouseout before open timer fires
    unhover(link, document.body);
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('cancels close timer when re-hovering a qualifying link', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // Start close timer
    unhover(link, document.body);

    // Hover same link again (cancel close, start open)
    setupMock();
    hover(link);
    vi.advanceTimersByTime(300);
    expect(handle.close).not.toHaveBeenCalled();
  });
});

describe('Esc key', () => {
  it('pops only the top window from the stack', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const stopSpy = pressKey('Escape');
    expect(handle.close).toHaveBeenCalledTimes(1);
    expect(stopSpy).toHaveBeenCalled();
  });

  it('does not call stopImmediatePropagation when stack is empty', () => {
    const stopSpy = pressKey('Escape');
    expect(stopSpy).not.toHaveBeenCalled();
  });

  it('does not respond to non-Escape keys', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    pressKey('Enter');
    expect(handle.close).not.toHaveBeenCalled();
  });

  it('pops only top when multiple windows are open', () => {
    // Depth 0
    mockResolvePeekTarget.mockReturnValue({ path: 'notes/a.md' });
    const handle0 = setupMock('notes/a.md');
    const link0 = makeLinkEl('id0');
    hover(link0);
    vi.advanceTimersByTime(150);

    // Depth 1
    mockResolvePeekTarget.mockReturnValue({ path: 'notes/b.md' });
    const handle1 = setupMock('notes/b.md');
    const link1 = makeLinkEl('id1');
    handle0._el.appendChild(link1);
    hover(link1);
    vi.advanceTimersByTime(150);

    pressKey('Escape');
    expect(handle1.close).toHaveBeenCalledTimes(1);
    expect(handle0.close).not.toHaveBeenCalled();
  });
});

describe('pin behavior', () => {
  it('moves handle from stack to pinned on onPin callback', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // Trigger pin — window leaves stack
    handle.capturedOnPin!();

    // Escape should not close pinned handle (stack is now empty)
    pressKey('Escape');
    expect(handle.close).not.toHaveBeenCalled();
  });

  it('closes pinned windows on teardownPeek', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);
    handle.capturedOnPin!();

    teardownPeek();
    expect(handle.close).toHaveBeenCalled();
  });
});

describe('openFromWikiLink', () => {
  it('opens a window after 150ms delay', () => {
    const handle = setupMock();
    const el = makeLinkEl();
    openFromWikiLink('abc123', el);
    vi.advanceTimersByTime(149);
    expect(mockShowPeek).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(mockShowPeek).toHaveBeenCalledTimes(1);
    expect(capturedCalls[0].handle).toBe(handle);
  });

  it('does nothing when id does not resolve', () => {
    mockResolvePeekTarget.mockReturnValueOnce(null);
    openFromWikiLink('unknown', makeLinkEl());
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('cancels an existing close timer', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // Start close timer
    unhover(link, document.body);

    // openFromWikiLink should cancel close
    setupMock();
    openFromWikiLink('abc123', makeLinkEl('id2'));
    vi.advanceTimersByTime(300);
    expect(handle.close).not.toHaveBeenCalled();
  });

  it('does nothing before initPeek is called', () => {
    teardownPeek(); // config = null
    openFromWikiLink('abc123', makeLinkEl());
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });
});

describe('closeFromWikiLink', () => {
  it('starts close timer when relatedTarget is not live', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    closeFromWikiLink(document.body as unknown as Element);
    vi.advanceTimersByTime(250);
    expect(handle.close).toHaveBeenCalled();
  });

  it('does not start timer when relatedTarget is inside a peek window', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const innerEl = document.createElement('span');
    handle._el.appendChild(innerEl);

    closeFromWikiLink(innerEl);
    vi.advanceTimersByTime(300);
    expect(handle.close).not.toHaveBeenCalled();
  });

  it('leaving the link for a non-element does not throw', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // `relatedTarget` can be a Document (or other non-Element node) when the
    // pointer leaves the window entirely, e.g. into devtools.
    expect(() => closeFromWikiLink(document as unknown as Element)).not.toThrow();
    vi.advanceTimersByTime(250);
    expect(handle.close).toHaveBeenCalled();
  });

  it('does not start timer when relatedTarget is null', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    closeFromWikiLink(null);
    vi.advanceTimersByTime(300);
    // null relatedTarget IS considered non-live, so close timer starts
    expect(handle.close).toHaveBeenCalled();
  });

  it('does nothing before initPeek is called', () => {
    teardownPeek(); // config = null
    // should not throw
    closeFromWikiLink(null);
    vi.advanceTimersByTime(300);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });
});

describe('teardownPeek', () => {
  it('closes all open windows on teardown', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    teardownPeek();
    expect(handle.close).toHaveBeenCalled();
  });

  it('stops responding to events after teardown', () => {
    teardownPeek();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(200);
    expect(mockShowPeek).not.toHaveBeenCalled();
  });

  it('is safe to call twice', () => {
    teardownPeek();
    expect(() => teardownPeek()).not.toThrow();
  });
});

describe('MAX_DEPTH cap', () => {
  it('clamps stackDepth at MAX_DEPTH - 1 (4)', () => {
    // Build up 5 nested windows by nesting each inside the previous
    let prevHandle: FakeHandle | null = null;
    for (let i = 0; i < 5; i++) {
      const path = `notes/note${i}.md`;
      mockResolvePeekTarget.mockReturnValueOnce({ path });
      const handle = setupMock(path);
      const link = makeLinkEl(`id${i}`);
      if (prevHandle) {
        prevHandle._el.appendChild(link);
      }
      hover(link);
      vi.advanceTimersByTime(150);
      prevHandle = handle;
    }

    // The 5th window (depth 4) should have stackDepth clamped at 4 (MAX_DEPTH - 1)
    expect(capturedCalls.length).toBe(5);
    expect(capturedCalls[4].opts.stackDepth).toBe(4);
    // Verify the 6th call would also be clamped (depth 5 → clamped to 4)
    const path5 = 'notes/note5.md';
    mockResolvePeekTarget.mockReturnValueOnce({ path: path5 });
    const handle5 = setupMock(path5);
    const link5 = makeLinkEl('id5');
    prevHandle!._el.appendChild(link5);
    hover(link5);
    vi.advanceTimersByTime(150);
    expect(capturedCalls[5].opts.stackDepth).toBe(4);
    // suppress unused var warning
    void handle5;
  });
});

describe('context menu suppresses hover-out close', () => {
  // Simulates a menu opening/closing via the presence registry that
  // `context-menu.tsx` itself registers with — the same mechanism
  // `stack.ts` subscribes to via `onContextMenuOpenChange`. Also drops a
  // `.context-menu` marker in the DOM so `isLive`/`isContextMenuOpen`'s DOM
  // fallback and any `:hover`-based checks see a consistent picture.
  function addContextMenu(): { close: () => void } {
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    document.body.appendChild(menu);
    const unregister = registerContextMenuOpen();
    return {
      close: () => {
        unregister();
        menu.remove();
      },
    };
  }

  it('a peek stays open while a context menu opened from it is open', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // Right-clicking the link opened a context menu above the peek; the
    // pointer then moves off the link and onto the menu, firing a document
    // `mouseout` whose `relatedTarget` sits inside `.context-menu`.
    const menu = addContextMenu();
    unhover(link, document.querySelector('.context-menu'));

    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();
    menu.close();
  });

  it('after the menu closes, moving away closes the peek as usual', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const menu = addContextMenu();
    unhover(link, document.querySelector('.context-menu'));
    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();

    // The menu closes (e.g. an item was selected, or Escape/outside click).
    menu.close();

    // Normal hover-out rules resume: moving away from the link now starts
    // the usual close timer.
    unhover(link, document.body);
    vi.advanceTimersByTime(249);
    expect(handle.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handle.close).toHaveBeenCalled();
  });

  it('closeFromWikiLink (CM6 hover-end path) is also suppressed while any context menu is open', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    // A context menu opened from anywhere (not necessarily via the plain
    // mouseover/mouseout path) must still suppress the close — the
    // suppression lives in `scheduleClose` itself, not just in `isLive`.
    const menu = addContextMenu();

    closeFromWikiLink(document.body);
    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();

    menu.close();
    vi.advanceTimersByTime(250);
    expect(handle.close).toHaveBeenCalled();
  });

  it('an in-tree menu closing also re-checks the peek', () => {
    // The old MutationObserver only ever watched `document.body`'s direct
    // children, so it only ever saw `showContextMenu`'s body-level host. An
    // in-tree `<ContextMenu>` mounted elsewhere in the app tree (e.g. inside
    // a peek window) must re-check the peek on close just the same, since
    // both go through the same registry now.
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    act(() => {
      root.render(createElement(ContextMenu, { items: [], x: 0, y: 0, onClose: vi.fn() }));
    });

    unhover(link, container.querySelector('.context-menu'));
    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();

    unhover(link, document.body);
    vi.advanceTimersByTime(249);
    expect(handle.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handle.close).toHaveBeenCalled();
  });
});

describe('entity label delta push', () => {
  it('calls updateLabels on stacked handles when a delta arrives', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    expect(capturedDeltaCallback).not.toBeNull();
    capturedDeltaCallback!({
      op: 'update',
      entry: { id: 'abc1', path: 'notes/abc.md', title: 'New Title', type: 'note' },
    });

    expect(handle.updateLabels).toHaveBeenCalledTimes(1);
    expect(handle.updateLabels).toHaveBeenCalledWith(expect.any(Map));
  });

  it('calls updateLabels on pinned handles when a delta arrives', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);
    handle.capturedOnPin!(); // move to pinned

    capturedDeltaCallback!({
      op: 'update',
      entry: { id: 'abc1', path: 'notes/abc.md', title: 'New Title', type: 'note' },
    });

    expect(handle.updateLabels).toHaveBeenCalledTimes(1);
  });

  it('does not call updateLabels after teardown', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const savedCallback = capturedDeltaCallback!;
    teardownPeek();

    // delta fires after teardown (e.g. stale IPC message)
    savedCallback({ op: 'remove', path: 'notes/abc.md' });
    expect(handle.updateLabels).not.toHaveBeenCalled();
  });
});

describe('confirm dialog suppresses hover-out close', () => {
  // The dialog's full-screen backdrop fires a `mouseout` on the peek's link.
  it('a hover peek stays open while its leave-app warning is open', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const unregister = registerConfirmDialogOpen();
    unhover(link, document.body);
    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();
    unregister();
  });

  it('a hover peek closes after the leave-app warning closes if the pointer has left', () => {
    const handle = setupMock();
    const link = makeLinkEl();
    hover(link);
    vi.advanceTimersByTime(150);

    const unregister = registerConfirmDialogOpen();
    unhover(link, document.body);
    vi.advanceTimersByTime(1000);
    expect(handle.close).not.toHaveBeenCalled();

    unregister();
    vi.advanceTimersByTime(250);
    expect(handle.close).toHaveBeenCalled();
  });
});
