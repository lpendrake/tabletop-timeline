// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { t } from '../../../shared/i18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const saveNote = vi.fn(async (_path: string, _content: string) => true);

vi.mock('../data', () => ({
  notesData: {
    saveNote: (path: string, content: string) => saveNote(path, content),
    ensureNoteDirectories: vi.fn(async () => true),
    listFolder: vi.fn(async (dir: string) =>
      dir.endsWith('/notes')
        ? [{ name: 'npcs', isDirectory: true }]
        : [{ name: 'bob.md', isDirectory: false }],
    ),
    getEntityIndex: vi.fn(async () => [
      { id: 'bob1', path: 'notes/npcs/bob.md', title: 'Bob', type: 'note' },
    ]),
  },
}));
vi.mock('../load-note', () => ({
  loadNote: vi.fn(async () => ({ frontmatter: '', body: '# Bob' })),
}));

import { useNotesController } from '../hooks/useNotesController';

type Controller = ReturnType<typeof useNotesController>;

const BOB = { folder: 'npcs', path: 'bob.md', fileKind: 'note' as const };
const BOB_KEY = 'npcs/bob.md';
const BOB_PATH = '/campaign/notes/npcs/bob.md';

let root: Root | undefined;
let ctrl!: Controller;

function ControllerProbe() {
  ctrl = useNotesController({ campaignId: 'c1', campaignPath: '/campaign' });
  return null;
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function mountWithBobOpen() {
  localStorage.setItem('c1:notes:tabs', JSON.stringify([BOB]));
  localStorage.setItem('c1:notes:active-tab', JSON.stringify(BOB));
  (window as unknown as { fsApi: unknown }).fsApi = {
    onEntityDelta: () => () => {},
    getCampaignOpenNoteFolders: async () => ['npcs'],
    setCampaignOpenNoteFolders: async () => undefined,
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<ControllerProbe />));
  await flush();
  await flush();
  expect(ctrl.openFiles[BOB_KEY]?.content).toBe('# Bob');
}

function type(content: string) {
  act(() => ctrl.handleContentChange(BOB.folder, BOB.path, content));
}

async function closeBob() {
  await act(async () => {
    await ctrl.closeTab(BOB);
  });
}

describe('closing a note tab', () => {
  beforeEach(() => {
    saveNote.mockReset();
    saveNote.mockResolvedValue(true);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    localStorage.clear();
    vi.useRealTimers();
  });

  it('Closing a note straight after typing saves the latest text without asking', async () => {
    await mountWithBobOpen();
    type('# Bob\n\nA friendly innkeeper.');

    await closeBob();

    expect(ctrl.confirm).toBeNull();
    expect(saveNote).toHaveBeenCalledWith(BOB_PATH, '# Bob\n\nA friendly innkeeper.');
    expect(ctrl.tabs).toEqual([]);
  });

  it('A note whose save fails on close stays open and shows the error', async () => {
    await mountWithBobOpen();
    saveNote.mockResolvedValue(false);
    type('# Bob\n\nUnsaved words.');

    await closeBob();

    expect(ctrl.confirm).toBeNull();
    expect(ctrl.tabs).toEqual([BOB]);
    expect(ctrl.openFiles[BOB_KEY]).toMatchObject({
      content: '# Bob\n\nUnsaved words.',
      dirty: true,
    });
    expect(ctrl.toasts).toEqual([
      expect.objectContaining({
        message: t('notes:toasts.saveFailed', { key: BOB_KEY }),
        isError: true,
      }),
    ]);
  });

  it('Nothing is written after a note tab is closed and saved', async () => {
    await mountWithBobOpen();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    type('# Bob\n\nClosed quickly.');

    await closeBob();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(saveNote).toHaveBeenCalledTimes(1);
    expect(ctrl.openFiles[BOB_KEY]).toBeUndefined();
    expect(ctrl.savingState[BOB_KEY]).toBeUndefined();
    expect(ctrl.savedAt[BOB_KEY]).toBeUndefined();
  });
});
