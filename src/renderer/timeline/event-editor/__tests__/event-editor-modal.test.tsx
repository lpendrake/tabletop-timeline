// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

// ---- Mock heavy deps before imports ----
// NOTE: vi.mock paths are relative to THIS test file, not the component.

const confirmMock = vi.fn();
vi.mock('../../../shared/confirm-dialog/confirm-provider', () => ({
  useConfirm: () => ({ confirm: confirmMock, alert: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock('../../data/ports', () => ({
  timelinePort: {
    getEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
  },
  ConflictError: class ConflictError extends Error {
    constructor() {
      super('Conflict');
      this.name = 'ConflictError';
    }
  },
  FilenameConflictError: class FilenameConflictError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'FilenameConflictError';
    }
  },
}));

vi.mock('../../../notes/data', () => ({
  notesData: {
    getEntityIndex: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../../../shared/suggest-links', () => ({
  suggestLinks: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../peek/stack', () => ({
  openFromWikiLink: vi.fn(),
  closeFromWikiLink: vi.fn(),
}));

// Captures the latest props MarkdownEditor was rendered with, so tests can
// inspect contextMenu/knownIds without a real CodeMirror instance.
const lastMarkdownEditorProps: { current: Record<string, unknown> | null } = { current: null };

vi.mock('../../../notes/new-note-from-editor', () => ({
  runNewNoteFromEditor: vi.fn(),
}));

// Render MarkdownEditor as a simple textarea so onChange is testable.
// FormatToolbar renders its footerSlot inline so buttons are discoverable.
// Lets tests simulate "a completion list is open in the editor" without
// mounting a real CodeMirror view — set `popupOpenTarget` to the element an
// Escape keydown should be treated as originating from.
let popupOpenTarget: EventTarget | null = null;
vi.mock('../../../shared/markdown-editor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/markdown-editor')>()),
  isEditorPopupOpen: (target: EventTarget | null) =>
    popupOpenTarget !== null && target === popupOpenTarget,
  MarkdownEditor: (props: { onChange: (s: string) => void; content: string }) => {
    lastMarkdownEditorProps.current = props;
    return (
      <textarea data-testid="markdown-editor" onChange={(e) => props.onChange(e.target.value)} />
    );
  },
  FormatToolbar: ({
    footerSlot,
  }: {
    footerSlot: React.ReactNode;
    isEditable: boolean;
    viewRef: unknown;
  }) => <div data-testid="format-toolbar">{footerSlot}</div>,
  composeExtraItems:
    (...fns: (((ctx: unknown) => unknown[]) | undefined)[]) =>
    (ctx: unknown) =>
      fns.flatMap((fn) => fn?.(ctx) ?? []),
}));

vi.mock('../../../relationships/data', () => ({
  relationshipsData: {
    getTracks: () => Promise.resolve({ custom: [], optionAdditions: {}, deleted: [] }),
    getAllLedgers: () => Promise.resolve([]),
    getDefaults: () => Promise.resolve({ holder: null, observer: null, value: null }),
    setDefault: vi.fn().mockResolvedValue(undefined),
    addOption: vi.fn().mockResolvedValue({ ok: false, reason: 'unknown-track' }),
    onChanged: () => () => {},
    onLibraryChanged: () => () => {},
    onDefaultsChanged: () => () => {},
  },
}));

vi.mock('../../../relationships/editor/menu', () => ({
  buildRelationshipMenuItems: () => [],
}));

// FooterPortal renders inline so portal contents are in the same container.
vi.mock('../../../components/footer-portal', () => ({
  FooterPortal: ({ children }: { children: React.ReactNode; slot: string }) => (
    <div data-testid="footer-portal">{children}</div>
  ),
}));

vi.mock('../domain/initial-cursor', () => ({
  resolveInitialCursor: vi.fn().mockReturnValue(0),
}));

vi.mock('../../../../shared/entity-labels', () => ({
  buildEntityLabelMap: vi.fn().mockReturnValue(new Map()),
  buildEntityTagLabelMap: vi.fn().mockReturnValue(new Map()),
  applyEntityDelta: vi.fn((prev: unknown[]) => prev),
}));

vi.mock('../../../theme', () => ({
  ThemeProvider: {
    get: vi.fn().mockReturnValue({
      timeline: {
        eventColorPresets: [
          { id: 'default', value: '' },
          { id: 'crimson', value: '#a83030' },
          { id: 'custom', value: '__custom__' },
        ],
        days: {
          monday: '#bb0001',
          tuesday: '#bb0002',
          wednesday: '#bb0003',
          thursday: '#bb0004',
          friday: '#bb0005',
          saturday: '#bb0006',
          sunday: '#bb0007',
        },
      },
      // Read at import by the real markdown-editor theme (the editor mock spreads the original module).
      editor: { foldPlaceholder: 'inherit', invalid: 'inherit' },
    }),
  },
}));

// ---- Imports after mocks ----

import { timelinePort } from '../../data/ports';
import { EventEditorModal } from '../EventEditorModal';
import { fireEvent } from '@testing-library/react';
import { runNewNoteFromEditor } from '../../../notes/new-note-from-editor';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { ConflictError } from '../../data/ports';

const CAMPAIGN = '/fake/campaign';
const MTIME = '2026-01-01T00:00:00.000Z';

const EDIT_MODE = { sessionId: 1, filename: '4726-05-04-battle.md' };

const BASE_EVENT_DATA = {
  event: {
    filename: EDIT_MODE.filename,
    title: 'Big Battle',
    date: '4726-05-04',
    tags: [],
    body: '# Big Battle\n\nNotes here.',
    id: 'evt-abc123',
    mtime: MTIME,
  },
  lastModified: MTIME,
};

// ---- fsApi stub ----

const fsApiStub = {
  onEntityDelta: vi.fn().mockReturnValue(() => {}),
};

// ---- Test harness ----

let container: HTMLDivElement;
let root: Root;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
}

function teardown() {
  act(() => root.unmount());
  container.remove();
}

function getAllButtons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll('button'));
}

function findButton(text: string): HTMLButtonElement | undefined {
  return getAllButtons().find((b) => b.textContent?.trim() === text);
}

/** Render the editor in edit mode and wait for the load to complete. */
async function renderEdit(eventData = BASE_EVENT_DATA) {
  vi.mocked(timelinePort.getEvent).mockResolvedValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    eventData as any,
  );
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  const onPersisted = vi.fn();

  // Render synchronously
  act(() => {
    root.render(
      <EventEditorModal
        campaignPath={CAMPAIGN}
        mode={EDIT_MODE}
        onClose={onClose}
        onSaved={onSaved}
        onDeleted={onDeleted}
        onPersisted={onPersisted}
      />,
    );
  });

  // Flush the getEvent promise and the resulting state updates.
  // We need to drive microtasks without advancing fake timers.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

  return { onClose, onSaved, onDeleted, onPersisted };
}

/** Dirty the buffer by changing the body text via fireEvent (which properly triggers React). */
async function dirtyBuffer() {
  const editor = container.querySelector<HTMLTextAreaElement>('[data-testid="markdown-editor"]');
  if (!editor) throw new Error('markdown editor not found');
  await act(async () => {
    fireEvent.change(editor, { target: { value: '# Edited content' } });
  });
}

/** Flush pending async microtasks through React. */
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

// ---- Tests ----

describe('EventEditorModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmMock.mockReset().mockResolvedValue(true);
    popupOpenTarget = null;
    Object.defineProperty(window, 'fsApi', {
      value: fsApiStub,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    popupOpenTarget = null;
    teardown();
  });

  // ── Test 4: window-bar header and Title input are NOT rendered ──

  it('does not render the window-bar header or a Title input field', async () => {
    setup();
    await renderEdit();

    expect(container.querySelector('.event-editor-header')).toBeNull();
    expect(container.querySelector('.event-editor-title')).toBeNull();
    expect(container.querySelector('.event-editor-save-status')).toBeNull();
    expect(container.querySelector('.event-editor-close')).toBeNull();

    // No label containing "Title" visible in the form
    const labels = Array.from(container.querySelectorAll('.event-editor-field-label'));
    const titleLabel = labels.find((l) => l.textContent?.trim().toLowerCase() === 'title');
    expect(titleLabel).toBeUndefined();
  });

  // ── Test 5: footer shows Close (not Cancel) and no Save button ──

  it('shows Close button (not Cancel) and no Save button', async () => {
    setup();
    await renderEdit();

    const btnTexts = getAllButtons().map((b) => b.textContent?.trim());

    expect(btnTexts).toContain('Close');
    expect(btnTexts).not.toContain('Cancel');
    // Save / Saving… / ✓ Saved should all be absent
    expect(btnTexts.some((t) => t === 'Save' || t === 'Saving…' || t === '✓ Saved')).toBe(false);
  });

  // ── Effective title display and ID copy button are NOT rendered ──

  it('does not render the effective-title display or the ID copy button', async () => {
    setup();
    await renderEdit(BASE_EVENT_DATA);

    expect(container.querySelector('[aria-label="Copy event ID as wikilink"]')).toBeNull();
    expect(container.querySelector('.event-editor-effective-title')).toBeNull();
  });

  // ── Test 2a: Close with no changes just closes (no save) ──

  it('Close with no unsaved changes calls onClose immediately without saving', async () => {
    vi.useFakeTimers();
    setup();
    const { onClose, onSaved } = await renderEdit();

    const closeBtn = findButton('Close');
    expect(closeBtn).not.toBeUndefined();

    await act(async () => {
      closeBtn!.click();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(timelinePort.updateEvent).not.toHaveBeenCalled();
  });

  // ── Test 2b: Close with unsaved changes triggers save-then-close ──
  // No discard confirm prompt — the editor saves instead of discarding.

  it('Close with unsaved changes saves and then closes without a discard prompt', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onSaved } = await renderEdit();
    await dirtyBuffer();

    const closeBtn = findButton('Close');
    expect(closeBtn).not.toBeUndefined();

    await act(async () => {
      closeBtn!.click();
    });
    await flush();

    // No discard confirmation prompt was shown
    expect(confirmMock).not.toHaveBeenCalled();
    // Save was triggered and completed
    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  // ── Close when buffer is INVALID discards and closes without saving ──
  // With an empty title field and no H1 in the body, effectiveTitle is '' and
  // validateBuffer returns an error. Clicking Close must call onClose (discard)
  // instead of attempting to save — the user must never be trapped by an
  // un-saveable edit.

  it('Close when buffer is invalid calls onClose without saving', async () => {
    vi.useFakeTimers();
    setup();

    // An event with no title and no H1.
    const { onClose, onSaved } = await renderEdit({
      ...BASE_EVENT_DATA,
      event: { ...BASE_EVENT_DATA.event, title: '', body: 'No heading yet.' },
    });

    // Dirty the buffer with body that has no H1 (effectiveTitle stays '').
    const editor = container.querySelector<HTMLTextAreaElement>('[data-testid="markdown-editor"]');
    expect(editor).not.toBeNull();
    await act(async () => {
      fireEvent.change(editor!, { target: { value: 'just some prose, no heading' } });
    });

    const closeBtn = findButton('Close');
    expect(closeBtn).not.toBeUndefined();

    await act(async () => {
      closeBtn!.click();
    });
    await flush();

    // onClose must have been called (user is not trapped)
    expect(onClose).toHaveBeenCalledTimes(1);
    // No save must have been attempted
    expect(timelinePort.updateEvent).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  // ── Test 1: blurring a control input flushes pending save before 500ms ──

  it('blurring the date input flushes pending autosave before 500ms timer fires', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    await renderEdit();
    await dirtyBuffer();

    // Autosave timer is pending — 499ms hasn't elapsed
    expect(timelinePort.updateEvent).not.toHaveBeenCalled();

    // Blur the date input — should flush the save immediately
    const dateInput = container.querySelector<HTMLInputElement>(
      '[aria-label="Date (Golarian ISO)"]',
    );
    expect(dateInput).not.toBeNull();

    await act(async () => {
      fireEvent.blur(dateInput!);
    });
    await flush();

    // Save should have been called before the 500ms timer fires
    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
  });

  // ── Escape key: saves-then-closes (no discard confirm) ──

  it('Escape key triggers save-then-close without a discard prompt when dirty', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onSaved } = await renderEdit();
    await dirtyBuffer();

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    await flush();

    expect(confirmMock).not.toHaveBeenCalled();
    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('Escape while a completion list is open does not close (or save-and-close) the modal', async () => {
    setup();
    const { onClose, onSaved } = await renderEdit();
    await dirtyBuffer();

    const editorContent = document.createElement('div');
    document.body.appendChild(editorContent);
    popupOpenTarget = editorContent;

    await act(async () => {
      editorContent.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    await flush();

    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(timelinePort.updateEvent).not.toHaveBeenCalled();

    editorContent.remove();
  });

  // ── Verify autosave delay is 500ms not 2000ms ──

  it('autosave timer fires at 500ms (not 2000ms)', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    await renderEdit();
    await dirtyBuffer();

    // At 499ms: no save yet
    await act(async () => {
      vi.advanceTimersByTime(499);
    });
    expect(timelinePort.updateEvent).not.toHaveBeenCalled();

    // At 500ms: autosave timer fires
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
  });

  // ── onPersisted fires immediately on rename, ahead of any banner/close timer ──

  it('notifies the parent with the new filename as soon as an autosave renames the file', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event, filename: 'renamed-battle.md' } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onPersisted, onSaved } = await renderEdit();
    await dirtyBuffer();

    // Advance exactly through the 500ms autosave debounce — not the 900ms
    // saved-banner timer — so onPersisted must have fired on its own, ahead
    // of any timer-gated callback.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
    expect(onPersisted).toHaveBeenCalledTimes(1);
    expect(onPersisted).toHaveBeenCalledWith('renamed-battle.md');
    // The banner timer (900ms) hasn't elapsed yet, so onSaved must not have fired.
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('notifies the parent even when the modal unmounts before the saved banner clears', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event, filename: 'renamed-battle.md' } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onPersisted } = await renderEdit();
    await dirtyBuffer();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(onPersisted).toHaveBeenCalledWith('renamed-battle.md');

    // Unmount the modal (as the parent would on a rename) before the 900ms
    // saved-banner timer fires — this must not lose the notification, and
    // must not throw despite the pending timer being torn down.
    act(() => {
      root.render(<></>);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });

    // Only the one persist notification from the autosave — nothing further.
    expect(onPersisted).toHaveBeenCalledTimes(1);
  });

  // ── Edits made while an autosave is writing are never lost ──

  /** Makes the next updateEvent call wait until the returned `finish` is called. */
  function holdNextSave() {
    let finish!: () => void;
    vi.mocked(timelinePort.updateEvent).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              event: { ...BASE_EVENT_DATA.event } as any,
              lastModified: '2026-01-02T00:00:00.000Z',
            });
        }),
    );
    return { finish: () => act(async () => finish()) };
  }

  async function typeBody(value: string) {
    const editor = container.querySelector<HTMLTextAreaElement>('[data-testid="markdown-editor"]');
    await act(async () => {
      fireEvent.change(editor!, { target: { value } });
    });
  }

  function savedBodies(): string[] {
    return vi.mocked(timelinePort.updateEvent).mock.calls.map((call) => call[3]);
  }

  it('an edit made while an autosave is writing is saved when the event is closed straight after', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });
    const save = holdNextSave();

    const { onClose, onSaved } = await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(savedBodies()).toEqual(['# Edited content']);

    // Edit while the autosave is still writing, then let it finish.
    await typeBody('# Undone');
    await save.finish();
    await flush();

    await act(async () => {
      findButton('Close')!.click();
    });
    await flush();

    expect(savedBodies()).toEqual(['# Edited content', '# Undone']);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('an edit made while an autosave is writing is autosaved once that save finishes, never alongside it', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });
    const save = holdNextSave();

    await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await typeBody('# Undone');

    // The edit's own autosave delay passes while the first save is still writing.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(savedBodies()).toEqual(['# Edited content']);

    await save.finish();
    await flush();

    expect(savedBodies()).toEqual(['# Edited content', '# Undone']);
    // The second save is based on the file the first save wrote.
    expect(vi.mocked(timelinePort.updateEvent).mock.calls[1][4]).toBe('2026-01-02T00:00:00.000Z');
  });

  it('unmounting the editor (e.g. going to a note) saves an edit whose autosave had not fired yet', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    await renderEdit();
    await typeBody('# Edited content');

    // Ctrl+click or "Go to" on a note unmounts the timeline, and the editor with it.
    act(() => {
      root.render(<></>);
    });
    await flush();

    expect(savedBodies()).toEqual(['# Edited content']);
  });

  it('unmounting the editor after a failed autosave still saves the edit', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent)
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValue({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        event: { ...BASE_EVENT_DATA.event } as any,
        lastModified: '2026-01-02T00:00:00.000Z',
      });

    await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(savedBodies()).toEqual(['# Edited content']);

    act(() => {
      root.render(<></>);
    });
    await flush();

    expect(savedBodies()).toEqual(['# Edited content', '# Edited content']);
  });

  /** Clicks Delete and returns a function that answers the confirm dialog. */
  async function clickDeleteAndHoldConfirm() {
    let answer!: (ok: boolean) => void;
    confirmMock.mockImplementationOnce(() => new Promise<boolean>((r) => (answer = r)));
    await act(async () => {
      findButton('Delete')!.click();
    });
    return (ok: boolean) => act(async () => answer(ok));
  }

  it('a failed delete keeps the edit, which is saved when the editor unmounts', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.deleteEvent).mockRejectedValueOnce(new Error('locked'));
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onDeleted } = await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      findButton('Delete')!.click();
    });
    await flush();
    expect(timelinePort.deleteEvent).toHaveBeenCalledTimes(1);
    expect(onDeleted).not.toHaveBeenCalled();

    act(() => {
      root.render(<></>);
    });
    await flush();

    expect(savedBodies()).toEqual(['# Edited content']);
  });

  it('a delete confirmed while a save is writing waits for it and deletes the file that save wrote', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.deleteEvent).mockResolvedValue(undefined);
    let finish!: () => void;
    vi.mocked(timelinePort.updateEvent).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              event: { ...BASE_EVENT_DATA.event, filename: 'renamed-battle.md' } as any,
              lastModified: '2026-01-02T00:00:00.000Z',
            });
        }),
    );

    const { onDeleted } = await renderEdit();
    await typeBody('# Edited content');
    const answer = await clickDeleteAndHoldConfirm();
    // The autosave starts writing while the confirm dialog is open.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await answer(true);
    await flush();
    expect(timelinePort.deleteEvent).not.toHaveBeenCalled();

    await act(async () => finish());
    await flush();

    expect(timelinePort.deleteEvent).toHaveBeenCalledWith(
      CAMPAIGN,
      'renamed-battle.md',
      '2026-01-02T00:00:00.000Z',
    );
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('nothing is written after a delete, even with an unsaved edit when the editor unmounts', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.deleteEvent).mockResolvedValue(undefined);

    const { onDeleted } = await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      findButton('Delete')!.click();
    });
    await flush();
    expect(onDeleted).toHaveBeenCalledTimes(1);

    act(() => {
      root.render(<></>);
    });
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(timelinePort.updateEvent).not.toHaveBeenCalled();
  });

  it('Ctrl+S still closes the editor after its banner when typing goes on during the banner', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    const { onSaved } = await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    });
    await flush();
    expect(savedBodies()).toEqual(['# Edited content']);

    // Typing during the banner autosaves (and shows its own banner) before the close.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    await typeBody('# Edited again');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(savedBodies()).toEqual(['# Edited content', '# Edited again']);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('Escape straight after an autosave finishes saves an edit made while it was writing', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });
    const save = holdNextSave();

    const { onSaved } = await renderEdit();
    await typeBody('# Edited content');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await typeBody('# Undone');
    await save.finish();
    await flush();

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    await flush();

    expect(savedBodies()).toEqual(['# Edited content', '# Undone']);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  // ── Field captions are rendered ──

  it('renders the "Event Colour", "Tags", and "Event Date" captions', async () => {
    setup();
    await renderEdit();

    const labels = Array.from(container.querySelectorAll('.event-editor-field-label'));
    const texts = labels.map((l) => l.textContent?.trim());
    expect(texts).toContain('Event Colour');
    expect(texts).toContain('Tags');
    expect(texts).toContain('Event Date');
  });

  // ── Colour trigger opens the popover ──

  it('clicking the colour trigger opens a listbox popover with one option per preset', async () => {
    setup();
    await renderEdit();

    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Event colour"]');
    expect(trigger).not.toBeNull();

    act(() => {
      trigger!.click();
    });

    const listbox = document.querySelector('[role="listbox"]');
    expect(listbox).not.toBeNull();

    // One option per preset (3 in the mock: Default, Crimson, Custom…)
    const options = document.querySelectorAll('[role="option"]');
    expect(options.length).toBe(3);
  });

  // ── Selecting a colour preset persists the change ──

  it('selecting a preset colour from the popover calls updateEvent (via auto-save)', async () => {
    vi.useFakeTimers();
    setup();
    vi.mocked(timelinePort.updateEvent).mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      event: { ...BASE_EVENT_DATA.event } as any,
      lastModified: '2026-01-02T00:00:00.000Z',
    });

    await renderEdit();

    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Event colour"]');
    expect(trigger).not.toBeNull();

    act(() => {
      trigger!.click();
    });

    // Find the "Crimson" option in the popover
    const options = Array.from(document.querySelectorAll('[role="option"]'));
    const redOption = options.find((o) => o.textContent?.includes('Crimson')) as
      | HTMLElement
      | undefined;
    expect(redOption).not.toBeUndefined();

    await act(async () => {
      redOption!.click();
    });

    // Flush the auto-save
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    await flush();

    expect(timelinePort.updateEvent).toHaveBeenCalledTimes(1);
    const callArgs = vi.mocked(timelinePort.updateEvent).mock.calls[0];
    // The frontmatter (4th arg) should include the selected color
    expect(callArgs[2]).toMatchObject({ color: '#a83030' });
  });

  // ── Delete button: confirmed → calls deleteEvent ──

  it('clicking Delete when confirmed calls deleteEvent', async () => {
    setup();
    vi.mocked(timelinePort.deleteEvent).mockResolvedValue(undefined);
    const { onDeleted } = await renderEdit();

    const deleteBtn = findButton('Delete');
    expect(deleteBtn).not.toBeUndefined();

    await act(async () => {
      deleteBtn!.click();
    });
    await flush();

    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(timelinePort.deleteEvent).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  // ── Delete button: cancelled → does NOT call deleteEvent ──

  it('clicking Delete when cancelled does not call deleteEvent', async () => {
    setup();
    confirmMock.mockResolvedValueOnce(false);

    await renderEdit();

    const deleteBtn = findButton('Delete');
    expect(deleteBtn).not.toBeUndefined();

    await act(async () => {
      deleteBtn!.click();
    });
    await flush();

    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(timelinePort.deleteEvent).not.toHaveBeenCalled();
  });

  // ── "New note…" menu item ──

  it('passes a New note menu item to the editor and stays open after creating', async () => {
    setup();
    const { applyEntityDelta } = await import('../../../../shared/entity-labels');
    const actual = await vi.importActual<typeof import('../../../../shared/entity-labels')>(
      '../../../../shared/entity-labels',
    );
    vi.mocked(applyEntityDelta).mockImplementation(actual.applyEntityDelta);

    const { onClose } = await renderEdit();

    expect(lastMarkdownEditorProps.current?.contextMenu).toBeDefined();
    const contextMenu = lastMarkdownEditorProps.current!.contextMenu as {
      extraItems: (ctx: unknown) => { onSelect: () => void }[];
    };

    const fakeCtx = {
      view: { focus: vi.fn() },
      from: 0,
      to: 0,
      selectedText: '',
      replaceRange: vi.fn(),
    };
    const items = contextMenu.extraItems(fakeCtx);
    expect(items).toHaveLength(1);

    const createdNote = {
      id: 'newn',
      folder: 'npcs',
      filename: 'new-npc.md',
      title: 'New NPC',
      frontmatter: '',
      body: '',
    };
    vi.mocked(runNewNoteFromEditor).mockImplementation(async (_ctx, opts) => {
      opts.onCreated?.(createdNote);
      return createdNote;
    });

    await act(async () => {
      items[0].onSelect();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(runNewNoteFromEditor).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    const wikiLinks = lastMarkdownEditorProps.current!.wikiLinks as { knownIds: Set<string> };
    expect(wikiLinks.knownIds).toBeInstanceOf(Set);
    expect(wikiLinks.knownIds.has('newn')).toBe(true);
  });
});

describe('Every visible string in the event editor, new-event modal, session editor and filter chips is translated', () => {
  let restore: (() => Promise<void>) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    confirmMock.mockReset().mockResolvedValue(true);
    Object.defineProperty(window, 'fsApi', {
      value: fsApiStub,
      configurable: true,
      writable: true,
    });
  });

  afterEach(async () => {
    await act(async () => {
      await restore?.();
    });
    restore = undefined;
    vi.useRealTimers();
    teardown();
  });

  it('the event editor, its colour popover, reserved-tag warning, error banner and conflict panel', async () => {
    setup();
    vi.mocked(timelinePort.updateEvent).mockRejectedValue(new ConflictError());
    await renderEdit({
      ...BASE_EVENT_DATA,
      event: { ...BASE_EVENT_DATA.event, tags: ['plot'] as never[] },
    });
    await act(async () => {
      restore = await installPseudoLocale();
    });

    act(() => {
      container.querySelector<HTMLButtonElement>('[aria-label$="Event colour⟧"]')!.click();
    });
    const tagInput = container.querySelector<HTMLInputElement>('.event-editor-tag-input')!;
    await act(async () => {
      fireEvent.change(tagInput, { target: { value: 'id:x' } });
    });
    const dateInput = container.querySelector<HTMLInputElement>('.event-editor-date-input')!;
    await act(async () => {
      fireEvent.change(dateInput, { target: { value: '' } });
      fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    });
    expect(container.querySelector('.event-editor-error')).not.toBeNull();

    await act(async () => {
      fireEvent.change(dateInput, { target: { value: '4726-05-04' } });
      fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    });
    await flush();
    expect(container.querySelector('.event-editor-conflict-panel')).not.toBeNull();

    expect(
      untranslatedText(document.body, {
        // Fixture data and format examples (the ISO date placeholder).
        allow: ['plot', 'Big Battle', '4726-05-04T09:30'],
        skip: ['[data-testid="markdown-editor"]'],
      }),
    ).toEqual([]);
  });
});
