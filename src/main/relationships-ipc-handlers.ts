import { ipcMain } from 'electron';
import { getCampaignPath } from './campaign-state.js';
import { windowManager } from './windowManager.js';
import { getRelationshipsStore } from './relationships-store.js';
import {
  EMPTY_RELATIONSHIP_DEFAULTS,
  EMPTY_TRACK_LIBRARY,
  type TrackLibrary,
  type TrackSpec,
  type LibraryEditResult,
} from '../shared/relationships/index.js';
import { readRootDir } from './settings/root-dir.js';
import {
  addOption,
  deleteTrack,
  readTrackLibrary,
  saveTrack,
} from './settings/relationship-tracks.js';
import {
  getDisabledTracks,
  getRelationshipDefaults,
  isRelationshipDefaultKey,
  setRelationshipDefault,
  setTrackEnabled,
} from './settings/relationship-settings.js';
import { countCampaignsUsingTrack } from './track-usage-scan.js';

/** After a library write: rebuilds the open campaign's index from the new library and tells the renderer the library and every file's relationships changed. */
function libraryWritten(library: TrackLibrary): void {
  const store = getRelationshipsStore();
  store.setLibrary(library);
  const webContents = windowManager.getMainWindow()?.webContents;
  webContents?.send('relationships:libraryChanged');
  webContents?.send('relationships:changed', { paths: store.knownPaths() });
}

/** Runs a workspace-wide track edit; announces the new library on success, or reports `no-workspace` when no workspace is set. */
function editLibrary(edit: (rootDir: string) => LibraryEditResult): LibraryEditResult {
  const rootDir = readRootDir();
  if (!rootDir) return { ok: false, errors: [{ code: 'no-workspace' }] };
  const result = edit(rootDir);
  if (result.ok) libraryWritten(result.library);
  return result;
}

export function registerRelationshipsIpcHandlers() {
  ipcMain.handle('relationships:getAllLedgers', () => {
    return getRelationshipsStore().ledgers();
  });

  ipcMain.handle('relationships:getTracks', () => {
    const rootDir = readRootDir();
    if (!rootDir) return EMPTY_TRACK_LIBRARY;
    return readTrackLibrary(rootDir);
  });

  ipcMain.handle(
    'relationships:addOption',
    (_event, trackId: string, input: { label: string; mutual: boolean }) => {
      const rootDir = readRootDir();
      if (!rootDir) return { ok: false, reason: 'unknown-track' as const };

      const result = addOption(rootDir, trackId, input);
      if (result.ok) libraryWritten(result.library);
      return result;
    },
  );

  ipcMain.handle('relationships:saveTrack', (_event, spec: TrackSpec) =>
    editLibrary((rootDir) => saveTrack(rootDir, spec)),
  );

  ipcMain.handle('relationships:deleteTrack', (_event, id: string) =>
    editLibrary((rootDir) => deleteTrack(rootDir, id)),
  );

  ipcMain.handle('relationships:countCampaignsUsingTrack', (_event, id: string) => {
    const rootDir = readRootDir();
    return rootDir ? countCampaignsUsingTrack(rootDir, id) : 0;
  });

  ipcMain.handle('relationships:getDisabledTracks', () => {
    const campaignPath = getCampaignPath();
    return campaignPath ? getDisabledTracks(campaignPath) : [];
  });

  ipcMain.handle('relationships:setTrackEnabled', (_event, id: string, enabled: boolean) => {
    const campaignPath = getCampaignPath();
    if (!campaignPath) return;
    const disabled = setTrackEnabled(campaignPath, id, enabled);
    windowManager
      .getMainWindow()
      ?.webContents.send('relationships:disabledTracksChanged', disabled);
  });

  ipcMain.handle('relationships:getInvalid', () => {
    return getRelationshipsStore().invalid();
  });

  ipcMain.handle('relationships:getTitles', () => {
    return getRelationshipsStore().titles();
  });

  ipcMain.handle('relationships:getUndatedSets', () => {
    return getRelationshipsStore().undatedSets();
  });

  ipcMain.handle('relationships:getDirectives', (_event, paths: string[]) => {
    return getRelationshipsStore().directivesIn(paths);
  });

  ipcMain.handle('relationships:getDefaults', () => {
    const campaignPath = getCampaignPath();
    return campaignPath ? getRelationshipDefaults(campaignPath) : EMPTY_RELATIONSHIP_DEFAULTS;
  });

  ipcMain.handle('relationships:setDefault', (_event, key: unknown, value: unknown) => {
    const campaignPath = getCampaignPath();
    if (!campaignPath) return;
    if (!isRelationshipDefaultKey(key)) return;
    if (value !== null && typeof value !== 'string') return;
    setRelationshipDefault(campaignPath, key, value);
    windowManager
      .getMainWindow()
      ?.webContents.send('relationships:defaultsChanged', getRelationshipDefaults(campaignPath));
  });
}
