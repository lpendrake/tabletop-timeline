import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const updater = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => void>(),
}));
const windows = vi.hoisted(() => ({ main: null as { webContents: { send: () => void } } | null }));

vi.mock('electron', () => ({
  app: { isPackaged: true },
  ipcMain: { handle: vi.fn() },
}));

vi.mock('electron-updater', () => ({
  default: {
    autoUpdater: {
      on: (event: string, fn: (...args: unknown[]) => void) => updater.handlers.set(event, fn),
      checkForUpdates: vi.fn(),
      downloadUpdate: vi.fn(),
      quitAndInstall: vi.fn(),
    },
  },
}));

vi.mock('../windowManager.js', () => ({
  windowManager: { getMainWindow: () => windows.main },
}));

import type { UpdateInfo } from 'electron-updater';
import {
  availableUpdate,
  installsInApp,
  parseUpdateRepo,
  readUpdateRepo,
  registerAppUpdates,
  releaseNotesText,
  releasePageUrl,
} from '../app-update.js';

describe('update install route', () => {
  it("links to the GitHub release page of the version's v-prefixed tag", () => {
    expect(releasePageUrl({ owner: 'acme', repo: 'ttt' }, '1.4.0-beta.2')).toBe(
      'https://github.com/acme/ttt/releases/tag/v1.4.0-beta.2',
    );
  });

  it("macOS offers the release page because Squirrel.Mac won't install an update without a Developer ID signature", () => {
    expect(installsInApp('darwin')).toBe(false);
  });

  it('Windows installs updates in the app', () => {
    expect(installsInApp('win32')).toBe(true);
  });
});

describe('available update', () => {
  const info = { version: '2.0.0', releaseNotes: 'Notes' } as UpdateInfo;

  it('on macOS an available update links to its release page', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-update-'));
    try {
      const file = path.join(dir, 'app-update.yml');
      fs.writeFileSync(file, 'provider: github\nowner: acme\nrepo: ttt\n');

      expect(availableUpdate(info, 'darwin', () => file)).toEqual({
        version: '2.0.0',
        releaseNotes: 'Notes',
        install: { kind: 'release-page', url: 'https://github.com/acme/ttt/releases/tag/v2.0.0' },
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('on Windows an available update installs in the app without reading the update config', () => {
    const configPath = vi.fn(() => '/does/not/exist/app-update.yml');

    expect(availableUpdate(info, 'win32', configPath)).toEqual({
      version: '2.0.0',
      releaseNotes: 'Notes',
      install: { kind: 'in-app' },
    });
    expect(configPath).not.toHaveBeenCalled();
  });
});

describe('update config', () => {
  it('reads the GitHub owner and repo from the packaged update config', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-update-'));
    try {
      const file = path.join(dir, 'app-update.yml');
      fs.writeFileSync(
        file,
        'provider: github\nowner: acme\nrepo: ttt\nupdaterCacheDirName: ttt-updater\n',
      );

      expect(readUpdateRepo(file)).toEqual({ owner: 'acme', repo: 'ttt' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects an update config that doesn't publish to GitHub", () => {
    expect(() => parseUpdateRepo({ provider: 'generic', url: 'https://x.test' })).toThrow(/GitHub/);
  });

  it('rejects an update config without an owner or repo', () => {
    expect(() => parseUpdateRepo({ provider: 'github', repo: 'ttt' })).toThrow(/owner or repo/);
    expect(() => parseUpdateRepo({ provider: 'github', owner: 'acme', repo: '' })).toThrow(
      /owner or repo/,
    );
  });
});

describe('release notes', () => {
  it('release notes given as text are used as-is', () => {
    expect(releaseNotesText('Fixes <b>things</b>')).toBe('Fixes <b>things</b>');
  });

  it('per-version release notes are joined into one text', () => {
    expect(
      releaseNotesText([
        { version: '1.1.0', note: 'First' },
        { version: '1.2.0', note: 'Second' },
      ]),
    ).toBe('First\nSecond');
  });

  it('release notes are empty when the release has none', () => {
    expect(releaseNotesText(null)).toBe('');
    expect(releaseNotesText(undefined)).toBe('');
  });
});

describe('registerAppUpdates', () => {
  beforeEach(() => {
    updater.handlers.clear();
    windows.main = null;
  });

  it('an update found while no window is open is not sent anywhere', () => {
    registerAppUpdates();

    expect(() => updater.handlers.get('update-available')?.({ version: '2.0.0' })).not.toThrow();
  });

  it('an update whose config cannot be read is logged, not thrown', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    windows.main = { webContents: { send: vi.fn() } };
    try {
      registerAppUpdates();

      expect(() => updater.handlers.get('update-available')?.({ version: '2.0.0' })).not.toThrow();
      expect(log).toHaveBeenCalled();
      expect(windows.main.webContents.send).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(process, 'platform', platform);
      log.mockRestore();
    }
  });
});
