import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { getRelationshipDefaults, setRelationshipDefault } from '../relationship-settings.js';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-rep-holder-test-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tmpDirs.length = 0;
});

const readSettings = (dir: string) =>
  JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf-8'));

describe('relationship defaults settings', () => {
  it('all unset when no settings.json exists', () => {
    const dir = makeTmpDir();
    expect(getRelationshipDefaults(dir)).toEqual({ holder: null, observer: null, value: null });
  });

  it("reads an existing campaign's default holder from its original key", () => {
    const dir = makeTmpDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({ defaultReputationHolder: 'a1b2', calendar: 'glrn' }),
    );
    expect(getRelationshipDefaults(dir)).toEqual({ holder: 'a1b2', observer: null, value: null });
  });

  it('round-trips holder, observer and value, each under its own key', () => {
    const dir = makeTmpDir();
    setRelationshipDefault(dir, 'holder', 'a1b2');
    setRelationshipDefault(dir, 'observer', 'c3d4');
    setRelationshipDefault(dir, 'value', ' 1 ');
    expect(getRelationshipDefaults(dir)).toEqual({ holder: 'a1b2', observer: 'c3d4', value: '1' });
    expect(readSettings(dir)).toEqual({
      defaultReputationHolder: 'a1b2',
      defaultReputationObserver: 'c3d4',
      defaultReputationValue: '1',
    });
  });

  it('null or blank removes only that key and keeps other settings', () => {
    const dir = makeTmpDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        defaultReputationHolder: 'a1b2',
        defaultReputationValue: '1',
        calendar: 'glrn',
      }),
    );
    setRelationshipDefault(dir, 'holder', null);
    setRelationshipDefault(dir, 'value', '  ');
    expect(getRelationshipDefaults(dir)).toEqual({ holder: null, observer: null, value: null });
    expect(readSettings(dir)).toEqual({ calendar: 'glrn' });
  });

  it('clearing when no file exists does not throw or create the file', () => {
    const dir = makeTmpDir();
    expect(() => setRelationshipDefault(dir, 'observer', null)).not.toThrow();
    expect(fs.existsSync(path.join(dir, 'settings.json'))).toBe(false);
  });

  it('ignores a non-string value', () => {
    const dir = makeTmpDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({ defaultReputationValue: 1 }),
    );
    expect(getRelationshipDefaults(dir).value).toBeNull();
  });
});
