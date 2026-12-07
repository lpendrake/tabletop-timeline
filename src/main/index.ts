import { app, BrowserWindow, ipcMain, protocol, net } from 'electron';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { windowManager } from './windowManager.js';
import { registerIpcHandlers } from './ipcHandlers.js';
import { registerCalendarIpcHandlers } from './calendar-ipc-handlers.js';
import { registerLanguageIpcHandlers } from './language-ipc-handlers.js';
import { checkForUpdates, registerAppUpdates } from './app-update.js';
import { FileWatcher } from './fileWatcher.js';
import { getCampaignPath, setCampaignPath } from './campaign-state.js';
import { CampaignLoader } from './campaign-loader.js';
import { buildEntityIndex, summarizeSkipped } from './entity-index.js';
import type { EntityIndexEntry, SkippedFile } from './entity-index.js';
import { buildMigrationTasks } from './migration/build-migration-tasks.js';
import { buildRelationshipIndex } from './relationships-index.js';
import { getRelationshipsStore } from './relationships-store.js';
import type { RelationshipFileInput } from './relationships-store.js';
import { readRootDir } from './settings/root-dir.js';
import { readLanguage } from './settings/language-settings.js';
import { i18n, t } from '../shared/i18n/index.js';
import { readTrackLibrary } from './settings/relationship-tracks.js';
import { EMPTY_TRACK_LIBRARY } from '../shared/relationships/index.js';

// The app keeps no OS-encrypted data, so Chromium never needs the macOS keychain. The mock
// keychain stops unsigned builds asking for the "Safe Storage" key after every update.
if (process.platform === 'darwin') app.commandLine.appendSwitch('use-mock-keychain');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'notes-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      bypassCSP: true,
      stream: true,
    },
  },
]);

const fileWatcher = new FileWatcher();

/** Forgets the open campaign: its path, its file watcher and its relationship data. */
function closeCampaign(): void {
  setCampaignPath(null);
  fileWatcher.stop();
  getRelationshipsStore().clear();
}

registerIpcHandlers();
registerCalendarIpcHandlers();
registerLanguageIpcHandlers();
registerAppUpdates();

/** Checking again for each new window lets a window reopened from the macOS Dock show the update notice. */
function openMainWindow(): void {
  windowManager.createMainWindow();
  checkForUpdates();
}

app.whenReady().then(async () => {
  await i18n.changeLanguage(readLanguage());

  // URL shape: notes-asset://current/notes/<folder>/assets/<file>
  protocol.handle('notes-asset', (request) => {
    if (!getCampaignPath()) {
      return new Response('No campaign open', { status: 404 });
    }
    const url = new URL(request.url);
    const relPath = decodeURIComponent(url.pathname.slice(1)); // strip leading /
    const campaignBase = path.resolve(getCampaignPath()!);
    const resolved = path.resolve(campaignBase, relPath);
    if (!resolved.startsWith(campaignBase + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(resolved).href);
  });

  openMainWindow();

  ipcMain.handle('campaign:open', async (event, campaignPath: string) => {
    const resolvedPath = path.resolve(campaignPath);
    setCampaignPath(resolvedPath);
    await fileWatcher.start(campaignPath, event.sender);

    let entityIndex: EntityIndexEntry[] = [];
    // Filled in by the entity-index scan below (one read per file) and
    // reused by the relationship-index task so campaign open never walks or
    // reads notes/timeline twice.
    let relationshipInputs: RelationshipFileInput[] = [];
    const loader = new CampaignLoader([
      ...buildMigrationTasks(resolvedPath),
      {
        name: t('main:loading.buildingEntityIndex'),
        task: async (onProgress) => {
          relationshipInputs = [];
          const skipped: SkippedFile[] = [];
          entityIndex = buildEntityIndex(resolvedPath, onProgress, relationshipInputs, skipped);
          const indexed = t('main:loading.filesIndexed', { count: entityIndex.length });
          const skippedSummary = summarizeSkipped(skipped);
          return skippedSummary ? `${indexed}\n${skippedSummary}` : indexed;
        },
      },
      {
        name: t('main:loading.buildingRelationshipIndex'),
        task: async (onProgress) => {
          const rootDir = readRootDir();
          const library = rootDir ? readTrackLibrary(rootDir) : EMPTY_TRACK_LIBRARY;
          const knownNotes = entityIndex
            .filter((e) => e.type === 'note')
            .map((e) => ({ path: e.path, id: e.id }));
          return buildRelationshipIndex(
            resolvedPath,
            library,
            knownNotes,
            onProgress,
            relationshipInputs,
          );
        },
      },
    ]);

    try {
      // The main process outlives a renderer reload — never let a previous
      // campaign's relationship data leak into this one.
      getRelationshipsStore().clear();
      const messages = await loader.run(event.sender);
      return { success: true, entityIndex, messages };
    } catch (err) {
      closeCampaign();
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, error: message };
    }
  });

  ipcMain.handle('campaign:close', async () => {
    closeCampaign();
    return true;
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      openMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  closeCampaign();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
