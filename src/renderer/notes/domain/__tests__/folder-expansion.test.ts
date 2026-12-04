import { describe, it, expect } from 'vitest';
import {
  existingFolderKeys,
  filterTree,
  filterTrees,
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

describe('filterTree', () => {
  it('a file matches the filter by title or by its name, case-insensitively', () => {
    const f = file('sub/bob.md', 'Captain Varr');
    expect(filterTree([f], 'varr')).toEqual([f]);
    expect(filterTree([f], 'bo')).toEqual([f]);
    expect(filterTree([file('sub/BOB.md', 'Other')], 'bob')).toHaveLength(1);
    expect(filterTree([f], 'zzz')).toEqual([]);
  });

  it('a folder matches when some file beneath it matches', () => {
    const tree = dir('a', [dir('a/b', [file('a/b/x.md', 'Dragon')]), file('a/y.md', 'Elf')]);
    expect(filterTree([tree], 'dragon')).toHaveLength(1);
    expect(filterTree([tree], 'elf')).toHaveLength(1);
    expect(filterTree([tree], 'orc')).toEqual([]);
    expect(filterTree([dir('empty', [])], 'a')).toEqual([]);
  });

  it('a folder whose name matches shows with everything beneath it', () => {
    const deep = file('inner/deep/rock.md', 'Rock');
    const inner = dir('inner', [dir('inner/deep', [deep])]);
    expect(filterTree([inner], 'inn')).toEqual([inner]);
    expect(filterTree([deep], 'inn', true)).toHaveLength(1);
    expect(filterTree([deep], 'inn')).toEqual([]);

    const partyRoom = dir('crew/party-room', [file('crew/party-room/a.md', 'A')]);
    expect(filterTree([partyRoom], 'party')).toEqual([partyRoom]);
    expect(filterTree([partyRoom.children[0]], 'party', true)).toHaveLength(1);
  });

  it('a query containing a slash or file extension matches nothing', () => {
    const tree = dir('party', [file('party/the-party.md', 'The Party')]);
    expect(filterTree([tree], '/')).toEqual([]);
    expect(filterTree([tree], 'md')).toEqual([]);
    expect(filterTree([tree], '.md')).toEqual([]);
    expect(filterTree([tree], 'party/the')).toEqual([]);
    expect(foldersContainingMatches({ party: [tree] }, '/').size).toBe(0);
  });

  it("searching a folder's name shows a note whose own name doesn't match", () => {
    const note = file('guilds/lantern.md', 'Lantern');
    const guilds = dir('guilds', [note]);
    expect(filterTree([guilds], 'guild')).toEqual([guilds]);
    expect(filterTree([note], 'guild', true)).toHaveLength(1);
    expect(filterTree([note], 'guild')).toEqual([]);
    expect(filterTrees({ factions: [guilds] }, 'factions')).toEqual({ factions: [guilds] });
  });

  it("a note found by its own name shows inside a folder whose name doesn't match", () => {
    const lantern = file('guilds/lantern.md', 'Lantern');
    const other = file('guilds/other.md', 'Other');
    const guilds = dir('guilds', [lantern, other]);
    expect(filterTree([guilds], 'lantern')).toEqual([{ ...guilds, children: [lantern] }]);
    expect(filterTrees({ factions: [guilds] }, 'lantern')).toEqual({
      factions: [{ ...guilds, children: [lantern] }],
    });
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

  it('a nested folder whose name matches is listed along with its ancestors', () => {
    expect(foldersContainingMatches(trees, 'b')).toEqual(new Set(['npcs', 'npcs/a', 'npcs/a/b']));
    expect(foldersContainingMatches(trees, 'city')).toEqual(new Set(['places', 'places/city']));
  });

  it('a top-level folder whose name matches lists every folder beneath it', () => {
    expect(foldersContainingMatches(trees, 'npcs')).toEqual(
      new Set(['npcs', 'npcs/a', 'npcs/a/b']),
    );
  });

  it('an empty folder whose name matches is still listed', () => {
    expect(foldersContainingMatches(trees, 'empt')).toEqual(new Set(['empty']));
    const withEmptyDir = { npcs: [dir('a', [dir('a/void', [])])] };
    expect(foldersContainingMatches(withEmptyDir, 'void')).toEqual(
      new Set(['npcs', 'npcs/a', 'npcs/a/void']),
    );
  });

  it("a file still matches by its own name inside a folder that doesn't match", () => {
    const party = { party: [file('the-best-team.md', 'The Best Team')] };
    expect(foldersContainingMatches(party, 'best')).toEqual(new Set(['party']));
    expect(filterTree(party.party, 'best')).toEqual(party.party);
    expect(foldersContainingMatches(party, 'party')).toEqual(new Set(['party']));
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
