// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { ContextMenuItem } from '../../../shared/context-menu';
import type { EditorMenuContext } from '../../../shared/markdown-editor';

const state = vi.hoisted(() => ({
  disabled: [] as string[],
  cb: null as ((ids: string[]) => void) | null,
  fetch: (): Promise<string[]> => Promise.resolve([]),
}));

vi.mock('../../data', () => ({
  relationshipsData: {
    getDefaults: () => Promise.resolve({ holder: null, observer: null, value: null }),
    onDefaultsChanged: () => () => {},
    onChanged: () => () => {},
    getAllLedgers: () => Promise.resolve([]),
    getUndatedSets: () => Promise.resolve([]),
    getDisabledTracks: () => state.fetch(),
    onDisabledTracksChanged: (cb: (ids: string[]) => void) => {
      state.cb = cb;
      return () => {
        state.cb = null;
      };
    },
  },
}));

import { useDisabledTracks } from '../use-disabled-tracks';
import { useRelationshipEditorConfig } from '../use-relationship-editor-config';
import { RelationshipDisabledTracksProvider } from '../../library-context';

function useConfig() {
  return useRelationshipEditorConfig({
    entityIndex: [],
    defaultReason: 'Unspecified',
    place: 'event',
    currentPath: () => 'timeline/e.md',
    at: () => 100,
    getDocText: () => '',
  });
}

function trackLabels(items: ContextMenuItem[]): string[] {
  const root = items[0];
  if (!root || root.kind !== 'submenu') return [];
  return root.items.map((i) => (i.kind === 'submenu' ? i.label : ''));
}

function menuLabels(contextMenu: {
  extraItems: (ctx: EditorMenuContext) => ContextMenuItem[];
}): string[] {
  const view = new EditorView({ state: EditorState.create({ doc: '' }) });
  const ctx: EditorMenuContext = { view, from: 0, to: 0, selectedText: '', replaceRange: () => {} };
  const labels = trackLabels(contextMenu.extraItems(ctx));
  view.destroy();
  return labels;
}

/** Provider fed by the real hook, as App does. */
function Wrapper({ children }: { children: ReactNode }) {
  const ids = useDisabledTracks('/campaigns/a');
  return (
    <RelationshipDisabledTracksProvider value={ids}>{children}</RelationshipDisabledTracksProvider>
  );
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  state.disabled = ['rp01'];
  state.cb = null;
  state.fetch = () => Promise.resolve(state.disabled);
});

describe('disabled tracks in the editor menu', () => {
  it('a disabled track is not offered in the editor menu', async () => {
    const { result } = renderHook(useConfig, { wrapper: Wrapper });
    await flush();
    const labels = menuLabels(result.current.contextMenu);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels).not.toContain('PF2E Reputation');
  });

  it('the menu updates when a track is re-enabled', async () => {
    const { result } = renderHook(useConfig, { wrapper: Wrapper });
    await flush();
    expect(menuLabels(result.current.contextMenu)).not.toContain('PF2E Reputation');

    act(() => state.cb?.([]));
    expect(menuLabels(result.current.contextMenu)).toContain('PF2E Reputation');
  });
});

describe('useDisabledTracks per campaign', () => {
  it('the disabled list reloads for each campaign opened and never leaks between campaigns', async () => {
    const lists: Record<string, string[]> = { '/c/a': ['rp01'], '/c/b': ['at01'] };
    let current = '';
    let releaseB: (ids: string[]) => void = () => {};
    state.fetch = () =>
      current === '/c/b'
        ? new Promise<string[]>((resolve) => {
            releaseB = resolve;
          })
        : Promise.resolve(lists[current] ?? []);

    current = '';
    const { result, rerender } = renderHook(({ path }) => useDisabledTracks(path), {
      initialProps: { path: null as string | null },
    });
    await flush();
    expect(result.current).toEqual([]);

    current = '/c/a';
    rerender({ path: '/c/a' });
    await flush();
    expect(result.current).toEqual(['rp01']);

    current = '/c/b';
    rerender({ path: '/c/b' });
    await flush();
    expect(result.current).toEqual([]);

    await act(async () => releaseB(lists['/c/b']));
    expect(result.current).toEqual(['at01']);
  });
});
