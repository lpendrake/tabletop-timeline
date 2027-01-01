// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, StrictMode, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { EditorState, type Extension } from '@codemirror/state';
import {
  relationshipTagsSpec,
  type Ledger,
  type RelationshipDefaults,
} from '../../../../shared/relationships';
import { directiveSettings } from '../../editor/config';
import type { ExternalSetConflictEntry } from '../../domain/external-set-conflicts';

const state = vi.hoisted(() => ({
  defaults: { holder: null, observer: null, value: null } as RelationshipDefaults,
  onDefaultsChangedCb: null as ((defaults: RelationshipDefaults) => void) | null,
  onChangedCbs: [] as Array<() => void>,
  ledgerFetches: 0,
  ledgers: [] as Ledger[],
  undatedFetches: 0,
  undatedSets: [] as Array<{ trackId: string; holder: string; observer: string; path: string }>,
}));

vi.mock('../../data', () => ({
  relationshipsData: {
    getDefaults: () => Promise.resolve(state.defaults),
    onDefaultsChanged: (cb: (defaults: RelationshipDefaults) => void) => {
      state.onDefaultsChangedCb = cb;
      return () => {
        state.onDefaultsChangedCb = null;
      };
    },
    onChanged: (cb: () => void) => {
      state.onChangedCbs.push(cb);
      return () => {
        state.onChangedCbs = state.onChangedCbs.filter((c) => c !== cb);
      };
    },
    getAllLedgers: () => {
      state.ledgerFetches++;
      return Promise.resolve(state.ledgers);
    },
    getUndatedSets: () => {
      state.undatedFetches++;
      return Promise.resolve(state.undatedSets);
    },
  },
}));

import { useRelationshipEditorConfig } from '../use-relationship-editor-config';

/** The directive settings an editor built from `liveExtensions` reads. */
const settingsOf = (liveExtensions: Extension) =>
  EditorState.create({ extensions: liveExtensions }).facet(directiveSettings);

let container: HTMLDivElement;
let root: Root;
let lastDefaultHolderId: string | null | undefined;

function Host() {
  const { liveExtensions } = useRelationshipEditorConfig({
    entityIndex: [],
    defaultReason: 'Unspecified',
    place: 'event',
    currentPath: () => 'timeline/e.md',
    at: () => 100,
    getDocText: () => '',
  });
  lastDefaultHolderId = settingsOf(liveExtensions).choices.defaultHolderId?.();
  return null;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  state.defaults = { holder: null, observer: null, value: null };
  state.onDefaultsChangedCb = null;
  state.onChangedCbs = [];
  state.ledgerFetches = 0;
  state.ledgers = [];
  state.undatedSets = [];
  state.undatedFetches = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useRelationshipEditorConfig default holder refresh', () => {
  it('refreshes on relationshipsData.onDefaultsChanged, not only on file changes', async () => {
    act(() => root.render(<Host />));
    await flush();
    expect(lastDefaultHolderId).toBeNull();

    expect(state.onDefaultsChangedCb).toBeTruthy();
    act(() => state.onDefaultsChangedCb!({ holder: 'npc-1', observer: null, value: null }));
    await flush();

    expect(lastDefaultHolderId).toBe('npc-1');
  });
});

let lastExternalSetConflicts: readonly ExternalSetConflictEntry[] | undefined;

const NOTE_INDEX = [
  { id: 'n1', path: 'notes/other.md', title: 'The Party', type: 'note' as const },
];

function NoteHost({ currentPath }: { currentPath: string }) {
  const { liveExtensions } = useRelationshipEditorConfig({
    entityIndex: NOTE_INDEX,
    defaultReason: 'Unspecified',
    place: 'note',
    currentPath: () => currentPath,
    at: () => null,
    getDocText: () => '',
  });
  lastExternalSetConflicts = settingsOf(liveExtensions).externalSetConflicts;
  return null;
}

describe('useRelationshipEditorConfig undated-Set conflicts (note editors only)', () => {
  it("fetches undated Sets, excludes this buffer's own path, and resolves titles from the entity index", async () => {
    state.undatedSets = [
      { trackId: 'rp01', holder: 'a1b2', observer: 'c3d4', path: 'notes/this.md' },
      { trackId: 'rp01', holder: 'a1b2', observer: 'c3d4', path: 'notes/other.md' },
    ];
    act(() => root.render(<NoteHost currentPath="notes/this.md" />));
    await flush();

    expect(lastExternalSetConflicts).toEqual([
      {
        trackId: 'rp01',
        holder: 'a1b2',
        observer: 'c3d4',
        path: 'notes/other.md',
        title: 'The Party',
      },
    ]);
  });

  it('keeps the same conflicts array across re-renders when nothing changed', async () => {
    state.undatedSets = [
      { trackId: 'rp01', holder: 'a1b2', observer: 'c3d4', path: 'notes/other.md' },
    ];
    act(() => root.render(<NoteHost currentPath="notes/this.md" />));
    await flush();
    const first = lastExternalSetConflicts;
    act(() => root.render(<NoteHost currentPath="notes/this.md" />));
    expect(lastExternalSetConflicts).toBe(first);
  });

  it('refreshes when relationships change elsewhere (relationshipsData.onChanged)', async () => {
    act(() => root.render(<NoteHost currentPath="notes/this.md" />));
    await flush();
    expect(lastExternalSetConflicts).toEqual([]);

    state.undatedSets = [
      { trackId: 'rp01', holder: 'a1b2', observer: 'c3d4', path: 'notes/other.md' },
    ];
    expect(state.onChangedCbs.length).toBeGreaterThan(0);
    await act(async () => {
      for (const cb of [...state.onChangedCbs]) cb();
    });
    await flush();

    expect(lastExternalSetConflicts).toEqual([
      {
        trackId: 'rp01',
        holder: 'a1b2',
        observer: 'c3d4',
        path: 'notes/other.md',
        title: 'The Party',
      },
    ]);
  });

  it('never fetches undated sets for an event editor', async () => {
    function EventHost() {
      useRelationshipEditorConfig({
        entityIndex: [],
        defaultReason: 'Unspecified',
        place: 'event',
        currentPath: () => 'timeline/e.md',
        at: () => 100,
        getDocText: () => '',
      });
      return null;
    }
    act(() => root.render(<EventHost />));
    await flush();
    expect(state.undatedFetches).toBe(0);
  });
});

describe('useRelationshipEditorConfig ledger snapshot under StrictMode', () => {
  function wrapper({ children }: { children: ReactNode }) {
    return <StrictMode>{children}</StrictMode>;
  }

  it('loads the saved ledgers up front, refreshes them on a change, and leaves no listener after unmount', async () => {
    const { result, unmount } = renderHook(
      () =>
        useRelationshipEditorConfig({
          entityIndex: [],
          defaultReason: 'Unspecified',
          place: 'event',
          currentPath: () => 'timeline/e.md',
          at: () => 100,
          getDocText: () => '',
        }),
      { wrapper },
    );
    const trackUsage = () =>
      settingsOf(result.current.liveExtensions).choices.trackUsage?.({
        trackId: relationshipTagsSpec.id,
        directives: [],
        excludeOrdinal: -1,
      });

    expect(state.onChangedCbs).toHaveLength(1);
    await flush();
    // Answered synchronously, without a fetch per call.
    const fetches = state.ledgerFetches;
    expect(trackUsage()).toEqual(new Map());
    expect(trackUsage()).toEqual(new Map());
    expect(state.ledgerFetches).toBe(fetches);

    state.ledgers = [
      {
        holder: 'haaa',
        observer: 'oaaa',
        track: relationshipTagsSpec.id,
        deltas: [{ op: 'add', key: 'member', at: 50, declaredIn: { path: 'a.md', ordinal: 0 } }],
      },
    ];
    await act(async () => {
      for (const cb of [...state.onChangedCbs]) cb();
    });
    await flush();
    expect(state.ledgerFetches).toBe(fetches + 1);
    expect(trackUsage()).toEqual(
      new Map([
        ['haaa', 50],
        ['oaaa', 50],
      ]),
    );

    unmount();
    expect(state.onChangedCbs).toHaveLength(0);
  });
});

describe('useRelationshipEditorConfig liveExtensions identity', () => {
  const options = (defaultReason: string, onOpenNote: (id: string) => void) => ({
    entityIndex: [],
    defaultReason,
    onOpenNote,
    place: 'event' as const,
    currentPath: () => 'timeline/e.md',
    at: () => 100,
    getDocText: () => '',
  });

  it('keeps the same object for unchanged inputs, even with a new onOpenNote each render', async () => {
    const opened: string[] = [];
    const { result, rerender } = renderHook(
      ({ reason }) => useRelationshipEditorConfig(options(reason, (id) => opened.push(id))),
      { initialProps: { reason: 'Ambush' } },
    );
    await flush();
    const first = result.current.liveExtensions;
    rerender({ reason: 'Ambush' });
    expect(result.current.liveExtensions).toBe(first);

    settingsOf(first).onOpenNote?.('n1');
    expect(opened).toEqual(['n1']);
  });

  it('builds a new object when defaultReason changes, carrying the new reason', async () => {
    const { result, rerender } = renderHook(
      ({ reason }) => useRelationshipEditorConfig(options(reason, () => {})),
      { initialProps: { reason: 'Ambush' } },
    );
    await flush();
    const first = result.current.liveExtensions;
    rerender({ reason: 'Night ambush' });
    expect(result.current.liveExtensions).not.toBe(first);
    expect(settingsOf(result.current.liveExtensions)).toMatchObject({
      defaultReason: 'Night ambush',
      place: 'event',
      readOnly: false,
    });
  });
});
