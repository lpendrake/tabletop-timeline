import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const { handlers, send, state } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  send: vi.fn(),
  state: { rootDir: null as string | null, campaignPath: null as string | null },
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn),
  },
}));
vi.mock('../windowManager.js', () => ({
  windowManager: { getMainWindow: () => ({ webContents: { send } }) },
}));
vi.mock('../settings/root-dir.js', () => ({ readRootDir: () => state.rootDir }));
vi.mock('../campaign-state.js', () => ({ getCampaignPath: () => state.campaignPath }));

import { registerRelationshipsIpcHandlers } from '../relationships-ipc-handlers.js';
import { getRelationshipsStore } from '../relationships-store.js';
import { getDisabledTracks, getRelationshipDefaults } from '../settings/relationship-settings.js';
import { readTrackLibrary } from '../settings/relationship-tracks.js';
import {
  attitudeSpec,
  RELATIONSHIP_TAGS_ID,
  type TrackSpec,
} from '../../shared/relationships/index.js';

const SPEC: TrackSpec = { ...attitudeSpec, id: 'cu01', name: 'Mood' };

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-rel-ipc-'));
  tmpDirs.push(dir);
  return dir;
}

function call(channel: string, ...args: unknown[]): unknown {
  return handlers.get(channel)!({}, ...args);
}

beforeEach(() => {
  handlers.clear();
  send.mockClear();
  state.rootDir = makeTmpDir();
  state.campaignPath = null;
  registerRelationshipsIpcHandlers();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

describe('relationship track IPC handlers', () => {
  it("saving a track rebuilds the open campaign's index and notifies the renderer", () => {
    const setLibrary = vi.spyOn(getRelationshipsStore(), 'setLibrary');

    const result = call('relationships:saveTrack', SPEC) as { ok: boolean };

    expect(result.ok).toBe(true);
    expect(setLibrary).toHaveBeenCalledWith(expect.objectContaining({ custom: [SPEC] }));
    expect(send).toHaveBeenCalledWith('relationships:libraryChanged');
    expect(readTrackLibrary(state.rootDir!).custom).toEqual([SPEC]);
  });

  it('saving, deleting or adding an option to a track tells the renderer that relationships changed', () => {
    const store = getRelationshipsStore();
    store.rebuild([{ path: 'notes/a.md', source: '', isEvent: false, noteId: 'a1b2' }]);
    const changed = () =>
      send.mock.calls.filter(([channel]) => channel === 'relationships:changed');
    const everyKnownFile = [['relationships:changed', { paths: ['notes/a.md'] }]];

    call('relationships:saveTrack', SPEC);
    expect(changed()).toEqual(everyKnownFile);

    send.mockClear();
    call('relationships:deleteTrack', 'cu01');
    expect(changed()).toEqual(everyKnownFile);

    send.mockClear();
    call('relationships:addOption', RELATIONSHIP_TAGS_ID, { label: 'ally', mutual: true });
    expect(changed()).toEqual(everyKnownFile);
    store.clear();
  });

  it('a rejected save writes nothing and does not notify', () => {
    const result = call('relationships:saveTrack', { ...SPEC, name: '' }) as { ok: boolean };

    expect(result.ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(readTrackLibrary(state.rootDir!).custom).toEqual([]);
  });

  it('deleting a track writes a tombstone and changes no campaign file', () => {
    const campaign = path.join(state.rootDir!, 'one');
    fs.mkdirSync(path.join(campaign, 'notes'), { recursive: true });
    fs.writeFileSync(path.join(campaign, 'campaign.md'), '---\nid: ab12\nname: one\n---\n');
    const note = path.join(campaign, 'notes', 'a.md');
    fs.writeFileSync(note, '---\nid: a1b2\n---\n{{cu01.set x}}\n');
    call('relationships:saveTrack', SPEC);
    const snapshot = (): string[] =>
      [path.join(campaign, 'campaign.md'), note].map((f) => fs.readFileSync(f, 'utf-8'));
    const before = snapshot();

    const result = call('relationships:deleteTrack', 'cu01') as { ok: boolean };

    expect(result.ok).toBe(true);
    const library = readTrackLibrary(state.rootDir!);
    expect(library.custom).toEqual([]);
    expect(library.deleted.map((t) => t.id)).toEqual(['cu01']);
    expect(snapshot()).toEqual(before);
  });

  it('counts the campaigns using a track, and 0 without a workspace', () => {
    expect(call('relationships:countCampaignsUsingTrack', 'cu01')).toBe(0);
    state.rootDir = null;
    expect(call('relationships:countCampaignsUsingTrack', 'cu01')).toBe(0);
  });

  it("disabling a track stores it in this campaign's settings only", () => {
    const a = path.join(state.rootDir!, 'a');
    const b = path.join(state.rootDir!, 'b');
    fs.mkdirSync(a);
    fs.mkdirSync(b);
    state.campaignPath = a;

    call('relationships:setTrackEnabled', 'rp01', false);

    expect(call('relationships:getDisabledTracks')).toEqual(['rp01']);
    expect(send).toHaveBeenCalledWith('relationships:disabledTracksChanged', ['rp01']);
    expect(getDisabledTracks(b)).toEqual([]);
    expect(fs.existsSync(path.join(b, 'settings.json'))).toBe(false);
  });

  it('re-enabling the last disabled track removes the disabledTracks key', () => {
    const a = path.join(state.rootDir!, 'a');
    fs.mkdirSync(a);
    fs.writeFileSync(path.join(a, 'settings.json'), JSON.stringify({ calendar: 'glrn' }));
    state.campaignPath = a;

    call('relationships:setTrackEnabled', 'rp01', false);
    call('relationships:setTrackEnabled', 'rp01', true);

    const settings = JSON.parse(fs.readFileSync(path.join(a, 'settings.json'), 'utf-8'));
    expect(settings).toEqual({ calendar: 'glrn' });
    expect(send).toHaveBeenLastCalledWith('relationships:disabledTracksChanged', []);
  });
});

describe('relationship defaults IPC handlers', () => {
  it('stores one default and announces all three', () => {
    const campaignPath = makeTmpDir();
    state.campaignPath = campaignPath;
    const expected = { holder: null, observer: 'sg01', value: null };

    call('relationships:setDefault', 'observer', 'sg01');

    expect(getRelationshipDefaults(campaignPath)).toEqual(expected);
    expect(send).toHaveBeenCalledWith('relationships:defaultsChanged', expected);
  });

  it('ignores an unknown key or a value that is neither text nor null', () => {
    const campaignPath = makeTmpDir();
    state.campaignPath = campaignPath;

    call('relationships:setDefault', 'calendar', 'glrn');
    call('relationships:setDefault', 'toString', 'x');
    call('relationships:setDefault', 'value', 1);
    call('relationships:setDefault', 'holder', { id: 'a1b2' });

    expect(fs.existsSync(path.join(campaignPath, 'settings.json'))).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
