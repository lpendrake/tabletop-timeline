// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useSaveSync, type UseSaveSyncResult } from '../hooks/useSaveSync';
import { notesData } from '../data';
import type { FileState } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../data', () => ({ notesData: { saveNote: vi.fn(async () => true) } }));

const KEY = 'npcs/bob.md';

interface Probe {
  sync: UseSaveSyncResult;
  openFiles: Record<string, FileState>;
  /** Types into the note, as the notes controller does. */
  edit: (content: string) => void;
}

let root: Root | undefined;

function SaveProbe({ onRender }: { onRender: (p: Probe) => void }) {
  const [openFiles, setOpenFiles] = useState<Record<string, FileState>>({
    [KEY]: { content: '# Bob', frontmatter: '', dirty: true, loading: false },
  });
  const sync = useSaveSync({
    openFiles,
    setOpenFiles,
    setFolderFiles: () => {},
    pushToast: () => {},
    campaignPath: '/campaign',
  });
  onRender({
    sync,
    openFiles,
    edit: (content) => {
      setOpenFiles((prev) => ({ ...prev, [KEY]: { ...prev[KEY], content, dirty: true } }));
      sync.setSavingState((prev) => ({ ...prev, [KEY]: 'dirty' }));
    },
  });
  return null;
}

function renderProbe(): () => Probe {
  let latest!: Probe;
  root = createRoot(document.createElement('div'));
  act(() => root!.render(<SaveProbe onRender={(p) => (latest = p)} />));
  return () => latest;
}

/** Makes the next note write wait until the returned `finish` is called. */
function holdNextWrite() {
  let finish!: () => void;
  vi.mocked(notesData.saveNote).mockImplementationOnce(
    () => new Promise<boolean>((resolve) => (finish = () => resolve(true))),
  );
  return { finish: () => act(async () => finish()) };
}

function writtenContents(): string[] {
  return vi.mocked(notesData.saveNote).mock.calls.map((call) => call[1]);
}

/** Starts a save, edits the note while it is writing, then lets the save finish. */
async function editDuringSave(probe: () => Probe, content: string) {
  const write = holdNextWrite();
  let saving!: Promise<void>;
  act(() => {
    saving = probe().sync.saveNow(KEY);
  });
  act(() => probe().edit(content));
  await write.finish();
  await act(async () => saving);
}

describe('note saving', () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('an edit made while a note is being saved stays unsaved, so closing the tab still catches it', async () => {
    vi.useFakeTimers();
    const probe = renderProbe();

    await editDuringSave(probe, '# Bob, edited');

    expect(probe().openFiles[KEY].dirty).toBe(true);
    expect(probe().sync.savingState[KEY]).toBe('dirty');
  });

  it('an edit made while a note is being saved is autosaved after that save', async () => {
    vi.useFakeTimers();
    const probe = renderProbe();

    await editDuringSave(probe, '# Bob, edited');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(writtenContents()).toEqual(['# Bob', '# Bob, edited']);
    expect(probe().openFiles[KEY].dirty).toBe(false);
    expect(probe().sync.savingState[KEY]).toBe('saved');
  });

  it('an edit that lands as a save finishes, before it is rendered, is still autosaved', async () => {
    vi.useFakeTimers();
    const probe = renderProbe();
    let finishWrite!: (ok: boolean) => void;
    vi.mocked(notesData.saveNote).mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finishWrite = resolve)),
    );

    let saving!: Promise<void>;
    act(() => {
      saving = probe().sync.saveNow(KEY);
    });
    // The write finishes and the user types before React renders the edit.
    await act(async () => {
      finishWrite(true);
      probe().edit('# Bob, edited');
      await saving;
    });

    expect(probe().openFiles[KEY].dirty).toBe(true);
    expect(probe().sync.savingState[KEY]).toBe('dirty');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(writtenContents()).toEqual(['# Bob', '# Bob, edited']);
  });

  it('an edit undone back to the text being written settles as clean, not stuck dirty', async () => {
    vi.useFakeTimers();
    const probe = renderProbe();
    const write = holdNextWrite();

    let saving!: Promise<void>;
    act(() => {
      saving = probe().sync.saveNow(KEY);
    });
    act(() => probe().edit('# Bob, edited'));
    act(() => probe().edit('# Bob'));
    await write.finish();
    await act(async () => saving);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(writtenContents()).toEqual(['# Bob']);
    expect(probe().openFiles[KEY].dirty).toBe(false);
    expect(probe().sync.savingState[KEY]).toBe('clean');
  });

  it('a save with no edits while writing marks the note saved', async () => {
    const probe = renderProbe();
    await act(async () => probe().sync.saveNow(KEY));

    expect(probe().openFiles[KEY].dirty).toBe(false);
    expect(probe().sync.savingState[KEY]).toBe('saved');
  });
});
