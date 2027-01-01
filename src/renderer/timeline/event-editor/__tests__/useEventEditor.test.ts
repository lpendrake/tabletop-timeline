// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEventEditor } from '../useEventEditor';
import { ConflictError } from '../../data/ports';
import type { EventListItem, EventWithMtime } from '../../data/types';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';

// ---- Mocks ----

const confirmMock = vi.fn();
vi.mock('../../../shared/confirm-dialog/confirm-provider', () => ({
  useConfirm: () => ({ confirm: confirmMock, alert: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock('../../data/ports', () => ({
  timelinePort: {
    deleteEvent: vi.fn(),
    getEvent: vi.fn(),
    readTemplate: vi.fn(),
  },
  ConflictError: class ConflictError extends Error {
    constructor() {
      super('Conflict');
      this.name = 'ConflictError';
    }
  },
}));

vi.mock('../create-event-checked', () => ({
  createEventChecked: vi.fn(),
}));

import { timelinePort } from '../../data/ports';
import { createEventChecked } from '../create-event-checked';
const mockDelete = vi.mocked(timelinePort.deleteEvent);
const mockGetEvent = vi.mocked(timelinePort.getEvent);
const mockReadTemplate = vi.mocked(timelinePort.readTemplate);
const mockCreateEventChecked = vi.mocked(createEventChecked);

const CAMPAIGN = '/fake/campaign';
const NO_IDS: ReadonlySet<string> = new Set();
const MTIME = '2026-01-01T00:00:00.000Z';
const FRESH_MTIME = '2026-01-02T00:00:00.000Z';

const ITEM: EventListItem = {
  filename: '4726-05-04-battle.md',
  title: 'Big Battle',
  date: '4726-05-04',
  mtime: MTIME,
};

const EVENT_WITH_MTIME: EventWithMtime = {
  event: {
    filename: ITEM.filename,
    title: ITEM.title,
    date: ITEM.date,
    tags: [],
    body: '',
    mtime: FRESH_MTIME,
  },
  lastModified: FRESH_MTIME,
};

beforeEach(() => {
  vi.clearAllMocks();
  confirmMock.mockReset().mockResolvedValue(true);
  mockReadTemplate.mockResolvedValue(null);
});

// ---- Initial state ----

describe('initial state', () => {
  it('starts with editorMode null and no conflict', () => {
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));
    expect(result.current.editorMode).toBeNull();
    expect(result.current.cardDeleteConflict).toBeNull();
  });
});

// ---- openEdit / closeEditor ----

describe('editor mode transitions', () => {
  it('openEdit opens the editor on the filename', () => {
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    expect(result.current.editorMode).toMatchObject({ filename: 'foo.md' });
  });

  it('closeEditor resets to null', () => {
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    act(() => result.current.closeEditor());
    expect(result.current.editorMode).toBeNull();
  });

  it('openEdit issues a fresh session id each time the same event is reopened', () => {
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    const firstId = (result.current.editorMode as { sessionId: number }).sessionId;
    act(() => result.current.closeEditor());
    act(() => result.current.openEdit('foo.md'));
    const secondId = (result.current.editorMode as { sessionId: number }).sessionId;
    expect(secondId).not.toBe(firstId);
  });
});

// ---- handleSaved / handlePersisted / handleDeleted ----

describe('handleSaved', () => {
  it('closes the editor', () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    act(() => result.current.handleSaved());
    expect(result.current.editorMode).toBeNull();
  });
});

describe('handlePersisted', () => {
  it('updates the stored filename but keeps the same session id', () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    const sessionId = (result.current.editorMode as { sessionId: number }).sessionId;

    act(() => result.current.handlePersisted('foo-renamed.md'));

    expect(result.current.editorMode).toMatchObject({
      filename: 'foo-renamed.md',
      sessionId,
    });
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('still refreshes the list even when the filename is unchanged', () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    act(() => result.current.openEdit('foo.md'));

    act(() => result.current.handlePersisted('foo.md'));

    expect(result.current.editorMode).toMatchObject({ filename: 'foo.md' });
    expect(onChanged).toHaveBeenCalledOnce();
  });
});

describe('handleDeleted', () => {
  it('closes editor and triggers refresh', () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    act(() => result.current.openEdit('foo.md'));
    act(() => result.current.handleDeleted());
    expect(result.current.editorMode).toBeNull();
    expect(onChanged).toHaveBeenCalledOnce();
  });
});

// ---- requestDeleteFromCard ----

describe('requestDeleteFromCard', () => {
  it('calls deleteEvent and refreshes on success', async () => {
    const onChanged = vi.fn();
    mockDelete.mockResolvedValue(undefined);
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    expect(confirmMock).toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledWith(CAMPAIGN, ITEM.filename, ITEM.mtime);
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('does nothing when user declines confirm', async () => {
    const onChanged = vi.fn();
    confirmMock.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    expect(mockDelete).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('sets cardDeleteConflict on ConflictError', async () => {
    const onChanged = vi.fn();
    mockDelete.mockRejectedValue(new ConflictError());
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    expect(result.current.cardDeleteConflict).toEqual({
      filename: ITEM.filename,
      title: ITEM.title,
    });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('does not set conflict on non-ConflictError', async () => {
    const onChanged = vi.fn();
    mockDelete.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    expect(result.current.cardDeleteConflict).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

// ---- resolveCardDeleteConflict ----

describe('resolveCardDeleteConflict', () => {
  it('cancel clears conflict without calling deleteEvent', async () => {
    const onChanged = vi.fn();
    mockDelete.mockRejectedValue(new ConflictError());
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));

    // Trigger conflict
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    await waitFor(() => expect(result.current.cardDeleteConflict).not.toBeNull());

    await act(async () => {
      await result.current.resolveCardDeleteConflict('cancel');
    });

    expect(result.current.cardDeleteConflict).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
    // Only the initial failing delete was called, not a second one
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('overwrite re-fetches mtime, retries delete, and refreshes', async () => {
    const onChanged = vi.fn();
    mockDelete.mockRejectedValueOnce(new ConflictError()).mockResolvedValueOnce(undefined);
    mockGetEvent.mockResolvedValue(EVENT_WITH_MTIME);
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));

    // Trigger conflict
    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    await waitFor(() => expect(result.current.cardDeleteConflict).not.toBeNull());

    await act(async () => {
      await result.current.resolveCardDeleteConflict('overwrite');
    });

    expect(mockGetEvent).toHaveBeenCalledWith(CAMPAIGN, ITEM.filename);
    expect(mockDelete).toHaveBeenNthCalledWith(2, CAMPAIGN, ITEM.filename, FRESH_MTIME);
    expect(result.current.cardDeleteConflict).toBeNull();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('overwrite clears conflict even on failure', async () => {
    const onChanged = vi.fn();
    mockDelete.mockRejectedValue(new ConflictError());
    mockGetEvent.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));

    await act(async () => {
      await result.current.requestDeleteFromCard(ITEM);
    });
    await waitFor(() => expect(result.current.cardDeleteConflict).not.toBeNull());

    await act(async () => {
      await result.current.resolveCardDeleteConflict('overwrite');
    });

    expect(result.current.cardDeleteConflict).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

// ---- openNewEventPrompt ----

describe('openNewEventPrompt', () => {
  it('seeds the initial date and clears any prior error', async () => {
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));

    // First open with an error state by simulating a duplicate
    const duplicateEvent: EventWithMtime = {
      event: {
        filename: '4726-05-04-battle.md',
        title: 'Big Battle',
        date: '4726-05-04',
        tags: [],
        body: '',
        mtime: MTIME,
      },
      lastModified: MTIME,
    };
    mockCreateEventChecked.mockResolvedValueOnce({ ok: false, reason: 'duplicate' });

    act(() => result.current.openNewEventPrompt('4726-05-04'));
    await act(async () => {
      await result.current.createAndOpen('Big Battle');
    });
    // Now there's an error
    expect(result.current.newEventPrompt?.error).not.toBeNull();

    // Re-open: error should be cleared and new date set
    act(() => result.current.openNewEventPrompt('4726-06-01'));
    expect(result.current.newEventPrompt).toEqual({ initialDate: '4726-06-01', error: null });
    void duplicateEvent; // suppress unused-variable warning
  });
});

// ---- createAndOpen ----

describe('createAndOpen', () => {
  it('writes the event and opens the editor at the template cursor', async () => {
    const onChanged = vi.fn();
    const successEvent: EventWithMtime = {
      event: {
        filename: '4726-05-04-battle.md',
        title: 'Big Battle',
        date: '4726-05-04',
        tags: [],
        body: '',
        mtime: MTIME,
      },
      lastModified: MTIME,
    };
    mockCreateEventChecked.mockResolvedValue({ ok: true, event: successEvent });

    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));

    act(() => result.current.openNewEventPrompt('4726-05-04'));
    await act(async () => {
      await result.current.createAndOpen('Big Battle');
    });

    // Prompt cleared
    expect(result.current.newEventPrompt).toBeNull();
    // onEventsChanged called once
    expect(onChanged).toHaveBeenCalledOnce();
    // Editor opened with the correct filename and a numeric cursor offset
    expect(result.current.editorMode).toMatchObject({
      filename: successEvent.event.filename,
    });
    expect(typeof (result.current.editorMode as { initialCursor?: number }).initialCursor).toBe(
      'number',
    );
  });

  it('names the file after a fresh id, so same-titled events at one moment get different files', async () => {
    mockCreateEventChecked.mockResolvedValue({
      ok: true,
      event: {
        event: { filename: 'x.md', title: 'Same', tags: [], body: '', mtime: MTIME },
        lastModified: MTIME,
      },
    });
    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), new Set(['used'])));

    for (let i = 0; i < 2; i++) {
      act(() => result.current.openNewEventPrompt('4726-05-04T09:30:00'));
      await act(async () => {
        await result.current.createOnly('Same');
      });
    }

    const [first, second] = mockCreateEventChecked.mock.calls.map(([, filename, fm]) => ({
      filename,
      id: fm.id,
    }));
    for (const { filename, id } of [first, second]) {
      expect(id).toMatch(/^[a-z0-9]{4}$/);
      expect(id).not.toBe('used');
      expect(filename).toBe(`4726-124T093000-${id}-same.md`);
    }
    expect(first.filename).not.toBe(second.filename);
  });

  it('on duplicate, keeps the prompt open with an error and does not open the editor', async () => {
    const onChanged = vi.fn();
    mockCreateEventChecked.mockResolvedValue({ ok: false, reason: 'duplicate' });

    const { result } = renderHook(() => useEventEditor(CAMPAIGN, onChanged, NO_IDS));

    act(() => result.current.openNewEventPrompt('4726-05-04'));
    await act(async () => {
      await result.current.createAndOpen('Big Battle');
    });

    // Prompt stays open with non-empty error
    expect(result.current.newEventPrompt).not.toBeNull();
    expect(result.current.newEventPrompt?.error).toBeTruthy();
    // Editor not opened
    expect(result.current.editorMode).toBeNull();
    // onEventsChanged not called
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('uses the template body when readTemplate resolves a template with <title>', async () => {
    const successEvent: EventWithMtime = {
      event: {
        filename: '4726-05-04-battle.md',
        title: 'Big Battle',
        date: '4726-05-04',
        tags: [],
        body: '',
        mtime: MTIME,
      },
      lastModified: MTIME,
    };
    mockReadTemplate.mockResolvedValue('# <title>\n\nNotes go here.\n');
    mockCreateEventChecked.mockResolvedValue({ ok: true, event: successEvent });

    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));

    act(() => result.current.openNewEventPrompt());
    await act(async () => {
      await result.current.createAndOpen('Big Battle');
    });

    expect(mockReadTemplate).toHaveBeenCalledWith(CAMPAIGN, 'event');
    expect(mockCreateEventChecked).toHaveBeenCalledWith(
      CAMPAIGN,
      expect.any(String),
      expect.any(Object),
      '# Big Battle\n\nNotes go here.\n',
    );
  });

  it('falls back to # title heading when readTemplate resolves null', async () => {
    const successEvent: EventWithMtime = {
      event: {
        filename: '4726-05-04-battle.md',
        title: 'Big Battle',
        date: '4726-05-04',
        tags: [],
        body: '',
        mtime: MTIME,
      },
      lastModified: MTIME,
    };
    mockReadTemplate.mockResolvedValue(null);
    mockCreateEventChecked.mockResolvedValue({ ok: true, event: successEvent });

    const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));

    act(() => result.current.openNewEventPrompt());
    await act(async () => {
      await result.current.createAndOpen('Big Battle');
    });

    expect(mockReadTemplate).toHaveBeenCalledWith(CAMPAIGN, 'event');
    expect(mockCreateEventChecked).toHaveBeenCalledWith(
      CAMPAIGN,
      expect.any(String),
      expect.any(Object),
      '# Big Battle\n\n',
    );
  });
});

describe('Event files created by the editor contain no translated text', () => {
  it('the filename, frontmatter and body written by the create path have no pseudo-locale text', async () => {
    const restore = await installPseudoLocale();
    try {
      mockCreateEventChecked.mockResolvedValue({ ok: true, event: EVENT_WITH_MTIME });
      const { result } = renderHook(() => useEventEditor(CAMPAIGN, vi.fn(), NO_IDS));

      act(() => result.current.openNewEventPrompt('4726-05-04'));
      await act(async () => {
        await result.current.createAndOpen('Big Battle');
      });

      expect(mockCreateEventChecked).toHaveBeenCalledOnce();
      const [, filename, frontmatter, body] = mockCreateEventChecked.mock.calls[0];
      expect(body).toContain('Big Battle');
      expect(JSON.stringify({ filename, frontmatter, body })).not.toContain('⟦');
    } finally {
      await restore();
    }
  });
});
