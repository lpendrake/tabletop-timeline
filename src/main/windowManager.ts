import { app, BrowserWindow } from 'electron';
import * as path from 'node:path';
import { DEV_SERVER_URL, resolveRendererSource } from './renderer-source.js';

export class WindowManager {
  private mainWindow: BrowserWindow | null = null;

  public createMainWindow(): BrowserWindow {
    const win = new BrowserWindow({
      show: false, // Create hidden to avoid a "flicker" while maximizing
      autoHideMenuBar: true, // Clean "App" look, press Alt to show it
      icon: path.join(app.getAppPath(), 'src/assets/images/TTT.ico'),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(app.getAppPath(), 'dist/preload/index.cjs'),
      },
    });

    this.mainWindow = win;
    win.on('closed', () => {
      if (this.mainWindow === win) this.mainWindow = null;
    });

    win.maximize();
    win.show();

    if (resolveRendererSource(app.isPackaged, process.env) === 'dev-server') {
      win.loadURL(DEV_SERVER_URL);
    } else {
      win.loadFile(path.join(app.getAppPath(), 'dist/index.html'));
    }

    return win;
  }

  public getMainWindow(): BrowserWindow | null {
    return this.mainWindow;
  }
}

export const windowManager = new WindowManager();
