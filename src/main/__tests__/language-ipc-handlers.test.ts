import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

let userDataDir = '';

vi.mock('electron', () => ({
  app: { getPath: () => userDataDir },
  ipcMain: { handle: vi.fn() },
}));

import { i18n } from '../../shared/i18n/index.js';
import { installTestLocale } from '../../shared/i18n/__tests__/pseudo-locale.js';
import { setLanguage } from '../language-ipc-handlers.js';

// A second locale is injected so the switch away from English can be seen.
const DE = 'de';
let restoreLocale: () => Promise<void>;
const configFile = () => path.join(userDataDir, 'config.json');

beforeAll(() => {
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-language-ipc-test-'));
});

beforeEach(() => {
  restoreLocale = installTestLocale(DE, { common: { cancel: 'Abbrechen' } });
});

afterEach(async () => {
  if (fs.existsSync(configFile())) fs.rmSync(configFile());
  await restoreLocale();
});

describe('settings:setLanguage', () => {
  it("Setting the language saves it and switches the main process's text", async () => {
    await setLanguage(DE);

    expect(JSON.parse(fs.readFileSync(configFile(), 'utf-8')).language).toBe(DE);
    expect(i18n.t('common:cancel')).toBe('Abbrechen');
  });

  it('An unavailable language is rejected and nothing is saved', async () => {
    await expect(setLanguage('xx')).rejects.toThrow();

    expect(fs.existsSync(configFile())).toBe(false);
    expect(i18n.language).toBe('en');
  });
});
