import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { renameWithoutOverwrite, writeFileAtomic } from '../safe-file-ops.js';

const tmpDirs: string[] = [];
afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-safe-file-ops-'));
  tmpDirs.push(dir);
  return dir;
}

describe('renameWithoutOverwrite', () => {
  it('renames to a free name', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'a.md'), 'A');

    expect(renameWithoutOverwrite(path.join(dir, 'a.md'), path.join(dir, 'b.md'))).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['b.md']);
  });

  it('refuses to replace a different existing file and leaves both as they were', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'a.md'), 'A');
    fs.writeFileSync(path.join(dir, 'b.md'), 'B');

    expect(renameWithoutOverwrite(path.join(dir, 'a.md'), path.join(dir, 'b.md'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'a.md'), 'utf-8')).toBe('A');
    expect(fs.readFileSync(path.join(dir, 'b.md'), 'utf-8')).toBe('B');
  });
});

describe('renameWithoutOverwrite and case', () => {
  it('refuses a different file that only matches the target by file id, never by name', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'a.md'), 'A');
    // A hard link shares the file id, as distinct files can on drives that report bad ids.
    fs.linkSync(path.join(dir, 'a.md'), path.join(dir, 'other.md'));

    expect(renameWithoutOverwrite(path.join(dir, 'a.md'), path.join(dir, 'other.md'))).toBe(false);
  });
});

describe('writeFileAtomic', () => {
  it('replaces the content and leaves no temporary file behind', () => {
    const dir = tmp();
    const file = path.join(dir, 'a.md');
    fs.writeFileSync(file, 'old');

    writeFileAtomic(file, 'new');

    expect(fs.readFileSync(file, 'utf-8')).toBe('new');
    expect(fs.readdirSync(dir)).toEqual(['a.md']);
  });

  it('writes through a symbolic link, which stays a link', () => {
    const dir = tmp();
    const target = path.join(dir, 'real.md');
    const link = path.join(dir, 'link.md');
    fs.writeFileSync(target, 'old');
    fs.symlinkSync(target, link);

    writeFileAtomic(link, 'new');

    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(target, 'utf-8')).toBe('new');
  });

  it('keeps the file permissions', () => {
    const dir = tmp();
    const file = path.join(dir, 'a.md');
    fs.writeFileSync(file, 'old', { mode: 0o640 });
    fs.chmodSync(file, 0o640);

    writeFileAtomic(file, 'new');

    expect(fs.statSync(file).mode & 0o777).toBe(0o640);
  });

  it('leaves the file as it was and removes the temporary file when the replace fails', () => {
    const dir = tmp();
    const file = path.join(dir, 'a.md');
    fs.mkdirSync(file); // a directory cannot be replaced by a file

    expect(() => writeFileAtomic(file, 'new')).toThrow();
    expect(fs.statSync(file).isDirectory()).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['a.md']);
  });
});
