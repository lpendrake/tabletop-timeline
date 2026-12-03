import { app, ipcMain } from 'electron';
import pkg from 'electron-updater';
import type { UpdateInfo } from 'electron-updater';
import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';
import type { AvailableUpdate, UpdateInstall } from '../shared/app-update.js';
import { windowManager } from './windowManager.js';

const { autoUpdater } = pkg;

export interface GitHubRepo {
  owner: string;
  repo: string;
}

/**
 * Whether an update can be downloaded and installed from inside the app.
 * Squirrel.Mac refuses to install an update into an app that isn't signed with an
 * Apple Developer ID, so on macOS the user is sent to the release page instead.
 */
export function installsInApp(platform: NodeJS.Platform): boolean {
  return platform !== 'darwin';
}

/** The page of one specific release: `/releases/latest` may not be the version that was found, and skips prereleases. */
export function releasePageUrl(repo: GitHubRepo, version: string): string {
  return `https://github.com/${repo.owner}/${repo.repo}/releases/tag/v${version}`;
}

export function parseUpdateRepo(config: unknown): GitHubRepo {
  const c = (config ?? {}) as Record<string, unknown>;
  if (c.provider !== 'github') {
    throw new Error(`Update config must publish to GitHub, found provider "${String(c.provider)}"`);
  }
  const { owner, repo } = c;
  if (typeof owner !== 'string' || !owner || typeof repo !== 'string' || !repo) {
    throw new Error('Update config is missing the GitHub owner or repo');
  }
  return { owner, repo };
}

/**
 * Reads the packaged `app-update.yml`, which electron-builder generates from
 * `build.publish` in package.json.
 */
export function readUpdateRepo(configPath: string): GitHubRepo {
  return parseUpdateRepo(yaml.load(fs.readFileSync(configPath, 'utf8')));
}

export function releaseNotesText(notes: UpdateInfo['releaseNotes']): string {
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) return notes.map((r) => r.note).join('\n');
  return '';
}

/**
 * Builds what the renderer is told about a newer version. `configPath` is only called, and the
 * update config only read, when the update has to be offered as a release page.
 */
export function availableUpdate(
  info: UpdateInfo,
  platform: NodeJS.Platform,
  configPath: () => string,
): AvailableUpdate {
  const install: UpdateInstall = installsInApp(platform)
    ? { kind: 'in-app' }
    : {
        kind: 'release-page',
        url: releasePageUrl(readUpdateRepo(configPath()), info.version),
      };
  return { version: info.version, releaseNotes: releaseNotesText(info.releaseNotes), install };
}

export function registerAppUpdates(): void {
  autoUpdater.autoDownload = false;

  autoUpdater.on('update-available', (info) => {
    let update: AvailableUpdate;
    try {
      update = availableUpdate(info, process.platform, () =>
        path.join(process.resourcesPath, 'app-update.yml'),
      );
    } catch (err) {
      console.error(
        'Could not prepare the update notice:',
        err instanceof Error ? err.message : err,
      );
      return;
    }
    windowManager.getMainWindow()?.webContents.send('app:updateAvailable', update);
  });

  autoUpdater.on('update-downloaded', () => {
    autoUpdater.quitAndInstall(false, true);
  });

  autoUpdater.on('error', (err) => {
    console.error('Auto-updater error:', err.message);
  });

  ipcMain.handle('app:installUpdate', async () => {
    await autoUpdater.downloadUpdate();
  });
}

export function checkForUpdates(): void {
  if (!app.isPackaged) return;
  // Failures are already logged by the `error` listener.
  autoUpdater.checkForUpdates().catch(() => undefined);
}
