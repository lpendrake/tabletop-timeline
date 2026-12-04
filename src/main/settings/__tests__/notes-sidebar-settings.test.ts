import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  getCampaignOpenNoteFolders,
  setCampaignOpenNoteFolders,
} from '../notes-sidebar-settings.js';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-notes-sidebar-test-'));
  tmpDirs.push(dir);
  return dir;
}

function writeSettings(dir: string, obj: unknown): string {
  const file = path.join(dir, 'settings.json');
  fs.writeFileSync(file, JSON.stringify(obj));
  return file;
}

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

describe('notes sidebar open folders', () => {
  it('a campaign with no settings file has no open folders', () => {
    expect(getCampaignOpenNoteFolders(makeTmpDir())).toEqual([]);
  });

  it('open folders round-trip through settings.json', () => {
    const dir = makeTmpDir();
    setCampaignOpenNoteFolders(dir, ['npcs', 'npcs/sub/deeper']);
    expect(getCampaignOpenNoteFolders(dir)).toEqual(['npcs', 'npcs/sub/deeper']);
  });

  it("saving open folders keeps the campaign's other settings", () => {
    const dir = makeTmpDir();
    const file = writeSettings(dir, { theme: 'x', calendar: 'glrn' });
    setCampaignOpenNoteFolders(dir, ['npcs']);
    const obj = JSON.parse(fs.readFileSync(file, 'utf-8'));
    expect(obj).toEqual({ theme: 'x', calendar: 'glrn', notesOpenFolders: ['npcs'] });
  });

  it('a malformed open-folders value reads as no open folders', () => {
    for (const bad of [{ npcs: true }, 7, 'npcs']) {
      const dir = makeTmpDir();
      writeSettings(dir, { notesOpenFolders: bad });
      expect(getCampaignOpenNoteFolders(dir)).toEqual([]);
    }
  });

  it('non-text and duplicate entries are ignored when reading', () => {
    const dir = makeTmpDir();
    writeSettings(dir, { notesOpenFolders: ['npcs', 3, null, '', 'npcs', 'plots', {}] });
    expect(getCampaignOpenNoteFolders(dir)).toEqual(['npcs', 'plots']);
  });

  it('saving no open folders removes the key', () => {
    const dir = makeTmpDir();
    const file = writeSettings(dir, { theme: 'x', notesOpenFolders: ['npcs'] });
    setCampaignOpenNoteFolders(dir, []);
    const obj = JSON.parse(fs.readFileSync(file, 'utf-8'));
    expect('notesOpenFolders' in obj).toBe(false);
    expect(obj.theme).toBe('x');

    const empty = makeTmpDir();
    setCampaignOpenNoteFolders(empty, []);
    expect(fs.existsSync(path.join(empty, 'settings.json'))).toBe(false);
  });
});
