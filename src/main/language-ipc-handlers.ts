import { ipcMain } from 'electron';
import { i18n, isLocale } from '../shared/i18n/index.js';
import { readLanguage, saveLanguage } from './settings/language-settings.js';

/** Saves the chosen language and switches the text the main process generates. */
export async function setLanguage(language: unknown): Promise<void> {
  if (!isLocale(language)) throw new Error(`Unavailable language: ${String(language)}`);
  saveLanguage(language);
  await i18n.changeLanguage(language);
}

export function registerLanguageIpcHandlers(): void {
  ipcMain.handle('settings:getLanguage', () => readLanguage());
  ipcMain.handle('settings:setLanguage', (_event, language: unknown) => setLanguage(language));
}
