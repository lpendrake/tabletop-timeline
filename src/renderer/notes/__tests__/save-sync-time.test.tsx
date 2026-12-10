// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BreadcrumbNav } from '../components/breadcrumb-nav';
import { useSaveSync, type UseSaveSyncResult } from '../hooks/useSaveSync';
import type { FileState } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../data', () => ({ notesData: { saveNote: vi.fn(async () => true) } }));

const SAVED_AT = new Date(2026, 0, 5, 14, 5, 9);

let root: Root | undefined;
let container: HTMLElement | undefined;

function SaveProbe({ onResult }: { onResult: (r: UseSaveSyncResult) => void }) {
  const openFiles: Record<string, FileState> = {
    'npcs/bob.md': { content: '# Bob', frontmatter: '', dirty: true, loading: false },
  };
  onResult(
    useSaveSync({
      openFiles,
      setOpenFiles: () => {},
      setFolderFiles: () => {},
      pushToast: () => {},
      campaignPath: '/campaign',
    }),
  );
  return null;
}

async function savedAtFor(languages: string[]): Promise<string> {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SAVED_AT);
  let latest!: UseSaveSyncResult;
  container = document.createElement('div');
  root = createRoot(container);
  act(() => root!.render(<SaveProbe onResult={(r) => (latest = r)} />));
  await act(async () => {
    await latest.saveNow('npcs/bob.md');
  });
  return latest.savedAt['npcs/bob.md'];
}

describe('saved-at time', () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    container = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("The saved-at time uses the user's regional time format", async () => {
    const us = await savedAtFor(['en-US']);
    expect(us).toBe(new Intl.DateTimeFormat('en-US', { timeStyle: 'medium' }).format(SAVED_AT));

    act(() => root?.unmount());
    const gb = await savedAtFor(['en-GB']);
    expect(gb).toBe(new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' }).format(SAVED_AT));

    act(() => root?.unmount());
    container = document.createElement('div');
    root = createRoot(container);
    act(() =>
      root!.render(
        <BreadcrumbNav
          activeTab={{ folder: 'npcs', path: 'bob.md' }}
          savingState={{ 'npcs/bob.md': 'saved' }}
          savedAt={{ 'npcs/bob.md': gb }}
        />,
      ),
    );
    expect(container.querySelector('.breadcrumb-status')?.textContent).toBe(`saved ${gb}`);
  });
});
