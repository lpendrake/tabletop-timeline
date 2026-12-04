import type { OpenTab, TreeNode } from '../types.ts';

/**
 * Every folder key that must be expanded to show something inside `dir`:
 * the top-level folder plus each intermediate nested path (`'a/b'` yields
 * `['a', 'a/b']`). `''` (notes root) yields none, since the root has no
 * folder row to expand.
 */
export function folderKeysToReveal(dir: string): string[] {
  if (dir === '') return [];
  const segments = dir.split('/');
  return segments.map((_, i) => segments.slice(0, i + 1).join('/'));
}

function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

/**
 * Adds the folder keys needed to show the tab's file. Returns the same
 * instance when nothing new is added. Never removes keys.
 */
export function revealTabFolders(
  open: ReadonlySet<string>,
  tab: OpenTab | null,
): ReadonlySet<string> {
  if (!tab || tab.folder === '') return open;
  const sub = dirname(tab.path);
  const dir = sub === '' ? tab.folder : `${tab.folder}/${sub}`;
  const missing = folderKeysToReveal(dir).filter((key) => !open.has(key));
  return missing.length === 0 ? open : new Set([...open, ...missing]);
}

/** A file matches by title or path; a folder when any descendant matches. `q` is lowercase. */
export function filterMatchesNode(node: TreeNode, q: string): boolean {
  if (node.kind === 'file')
    return node.title.toLowerCase().includes(q) || node.path.toLowerCase().includes(q);
  return node.children.some((child) => filterMatchesNode(child, q));
}

function collectMatchingFolders(
  nodes: TreeNode[],
  topFolder: string,
  q: string,
  out: Set<string>,
): void {
  for (const node of nodes) {
    if (node.kind === 'dir') {
      if (filterMatchesNode(node, q)) out.add(`${topFolder}/${node.path}`);
      collectMatchingFolders(node.children, topFolder, q, out);
    }
  }
}

/** Every folder key (top-level and nested) with at least one matching file beneath it. */
export function foldersContainingMatches(
  trees: Record<string, TreeNode[]>,
  q: string,
): Set<string> {
  const result = new Set<string>();
  for (const [topFolder, nodes] of Object.entries(trees)) {
    if (nodes.some((node) => filterMatchesNode(node, q))) result.add(topFolder);
    collectMatchingFolders(nodes, topFolder, q, result);
  }
  return result;
}

function collectFolderKeys(nodes: TreeNode[], topFolder: string, out: Set<string>): void {
  for (const node of nodes) {
    if (node.kind === 'dir') {
      out.add(`${topFolder}/${node.path}`);
      collectFolderKeys(node.children, topFolder, out);
    }
  }
}

/** Every folder key currently present: all top-level folders plus every nested folder. */
export function existingFolderKeys(
  folders: readonly string[],
  trees: Record<string, TreeNode[]>,
): Set<string> {
  const result = new Set(folders);
  for (const [topFolder, nodes] of Object.entries(trees))
    collectFolderKeys(nodes, topFolder, result);
  return result;
}

/** Drops keys that no longer exist. Returns the same instance when nothing is dropped. */
export function pruneOpenFolders(
  open: ReadonlySet<string>,
  existing: ReadonlySet<string>,
): ReadonlySet<string> {
  const kept = [...open].filter((key) => existing.has(key));
  return kept.length === open.size ? open : new Set(kept);
}

/** Sorted array so the persisted setting diffs stably. */
export function openFoldersToSetting(open: ReadonlySet<string>): string[] {
  return [...open].sort();
}
