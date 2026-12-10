import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

let userDataDir = '';

vi.mock('electron', () => ({
  app: { getPath: () => userDataDir },
}));

import { readLanguage, saveLanguage } from '../language-settings.js';

const configFile = () => path.join(userDataDir, 'config.json');

beforeAll(() => {
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-language-test-'));
});

afterEach(() => {
  if (fs.existsSync(configFile())) fs.rmSync(configFile());
});

describe('language setting', () => {
  it('The saved language is read back after a restart', () => {
    fs.writeFileSync(configFile(), JSON.stringify({ rootDir: '/campaigns' }));

    saveLanguage('en');

    expect(readLanguage()).toBe('en');
    expect(JSON.parse(fs.readFileSync(configFile(), 'utf-8'))).toEqual({
      rootDir: '/campaigns',
      language: 'en',
    });
  });

  it('A missing, malformed or unavailable saved language falls back to English', () => {
    expect(readLanguage()).toBe('en');

    fs.writeFileSync(configFile(), 'not json');
    expect(readLanguage()).toBe('en');

    for (const language of ['xx', '', 7, null, ['en']]) {
      fs.writeFileSync(configFile(), JSON.stringify({ language }));
      expect(readLanguage()).toBe('en');
    }
  });
});
