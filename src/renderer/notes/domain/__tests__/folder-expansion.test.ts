import { describe, it, expect } from 'vitest';
import {
  existingFolderKeys,
  filterMatchesNode,
  folderKeysToReveal,
  foldersContainingMatches,
  openFoldersToSetting,
  pruneOpenFolders,
  revealTabFolders,
} from '../folder-expansion';
import type { TreeDir, TreeFile, TreeNode } from '../../types';

function file(path: string, title: string): TreeFile {
  return {
    kind: 'file',
    name: path.split('/').pop()!,
    path,
    title,
    id: path,
    fileKind: 'note',
  };
}

function dir(path: string, children: TreeNode[]): TreeDir {
  return { kind: 'dir', name: path.split('/').pop()!, path, children };
}

describe('folderKeysToReveal', () => {
  it('returns just the top-level folder for a top-level note', () => {
    expect(folderKeysToReveal('npcs')).toEqual(['npcs']);
  });

  it('returns every intermediate path for a nested folder', () => {
    expect(folderKeysToReveal('factions/the-house-of-storms')).toEqual([
      'factions',
      'factions/the-house-of-storms',
    ]);
  });

  it('returns no paths for the notes root', () => {
    expect(folderKeysToReveal('')).toEqual([]);
  });
});

describe('revealTabFolders', () => {
  it('reveals every ancestor folder of a deeply nested file', () => {
    const result = revealTabFolders(new Set(), { folder: 'npcs', path: 'a/b/x.md' });
    expect([...result].sort()).toEqual(['npcs', 'npcs/a', 'npcs/a/b']);
  });

  it('reveals only the top-level folder for a file directly inside it', () => {
    const result = revealTabFolders(new Set(), { folder: 'npcs', path: 'x.md' });
    expect([...result]).toEqual(['npcs']);
  });

  it('reveals nothing for a file at the notes root or when no tab is open', () => {
    const open = new Set(['npcs']);
    expect([...revealTabFolders(open, { folder: '', path: 'x.md' })]).toEqual(['npcs']);
    expect([...revealTabFolders(open, null)]).toEqual(['npcs']);
    expect(revealTabFolders(new Set(), null).size).toBe(0);
  });

  it('keeps folders the user already opened', () => {
    const result = revealTabFolders(new Set(['places', 'places/city']), {
      folder: 'npcs',
      path: 'a/x.md',
    });
    expect([...result].sort()).toEqual(['npcs', 'npcs/a', 'places', 'places/city']);
  });

  it("returns the same set when the file's folders are already open", () => {
    const open = new Set(['npcs', 'npcs/a', 'other']);
    expect(revealTabFolders(open, { folder: 'npcs', path: 'a/x.md' })).toBe(open);
  });
});

describe('filterMatchesNode', () => {
  it('a file matches the filter by title or by path, case-insensitively', () => {
    const f = file('sub/bob.md', 'Captain Varr');
    expect(filterMatchesNode(f, 'varr')).toBe(true);
    expect(filterMatchesNode(f, 'sub/bo')).toBe(true);
    expect(filterMatchesNode(file('sub/BOB.md', 'Other'), 'bob')).toBe(true);
    expect(filterMatchesNode(f, 'zzz')).toBe(false);
  });

  it('a folder matches only when some file beneath it matches', () => {
    const tree = dir('a', [dir('a/b', [file('a/b/x.md', 'Dragon')]), file('a/y.md', 'Elf')]);
    expect(filterMatchesNode(tree, 'dragon')).toBe(true);
    expect(filterMatchesNode(tree, 'elf')).toBe(true);
    expect(filterMatchesNode(tree, 'orc')).toBe(false);
    expect(filterMatchesNode(dir('empty', []), 'a')).toBe(false);
  });
});

describe('foldersContainingMatches', () => {
  const trees: Record<string, TreeNode[]> = {
    npcs: [dir('a', [dir('a/b', [file('a/b/x.md', 'Dragon')])]), file('y.md', 'Elf')],
    places: [dir('city', [file('city/z.md', 'Tavern')])],
    empty: [],
  };

  it('lists every folder that contains a match, including collapsed and nested ones', () => {
    expect(foldersContainingMatches(trees, 'dragon')).toEqual(
      new Set(['npcs', 'npcs/a', 'npcs/a/b']),
    );
    expect(foldersContainingMatches(trees, 'tavern')).toEqual(new Set(['places', 'places/city']));
  });

  it('a top-level folder matches through a file directly inside it', () => {
    expect(foldersContainingMatches(trees, 'elf')).toEqual(new Set(['npcs']));
  });

  it('lists no folders when nothing matches', () => {
    expect(foldersContainingMatches(trees, 'zzz').size).toBe(0);
  });
});

describe('pruneOpenFolders', () => {
  const existing = existingFolderKeys(['npcs', 'places'], {
    npcs: [dir('a', [dir('a/b', [])])],
    places: [],
  });

  it('forgets saved folders that were deleted or renamed outside the app', () => {
    const result = pruneOpenFolders(new Set(['npcs', 'npcs/a', 'gone', 'npcs/old']), existing);
    expect([...result].sort()).toEqual(['npcs', 'npcs/a']);
  });

  it('forgets a nested folder whose parent was deleted', () => {
    const result = pruneOpenFolders(new Set(['places', 'removed', 'removed/child']), existing);
    expect([...result]).toEqual(['places']);
  });

  it('keeps the same set when every saved folder still exists', () => {
    const open = new Set(['npcs', 'npcs/a/b']);
    expect(pruneOpenFolders(open, existing)).toBe(open);
  });
});

describe('openFoldersToSetting', () => {
  it('saves open folders in a stable sorted order', () => {
    expect(openFoldersToSetting(new Set(['places', 'npcs/a', 'npcs']))).toEqual([
      'npcs',
      'npcs/a',
      'places',
    ]);
  });
});
