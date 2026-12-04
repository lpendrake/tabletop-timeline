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

/** The name the sidebar shows for a node: notes lose their `.md` extension, assets and folders keep their name. */
export function nodeDisplayName(node: TreeNode): string {
  const isNote = node.kind === 'file' && node.fileKind === 'note';
  return isNote ? node.name.replace(/\.md$/, '') : node.name;
}

function nameMatches(name: string, q: string): boolean {
  return name.toLowerCase().includes(q);
}

/**
 * Keeps the nodes that match `q` (lowercase): a node matches by its displayed
 * name, a file also by its title, and a folder also when any descendant
 * matches. Everything beneath a matching folder (`parentMatched`) is kept;
 * other folders keep only their matching children.
 */
export function filterTree(nodes: TreeNode[], q: string, parentMatched = false): TreeNode[] {
  const kept: TreeNode[] = [];
  for (const node of nodes) {
    const selfMatched = parentMatched || nameMatches(nodeDisplayName(node), q);
    if (node.kind === 'file') {
      if (selfMatched || nameMatches(node.title, q)) kept.push(node);
    } else if (selfMatched) {
      kept.push(node);
    } else {
      const children = filterTree(node.children, q);
      if (children.length > 0) kept.push({ ...node, children });
    }
  }
  return kept;
}

/** Whether `node` is kept by `filterTree`; `parentMatched` is true when a folder above it matched. */
export function filterMatchesNode(node: TreeNode, q: string, parentMatched = false): boolean {
  return filterTree([node], q, parentMatched).length > 0;
}

/**
 * The top-level folders that match `q` (by name, or through a matching node
 * beneath them), each with its filtered tree.
 */
export function filterTrees(
  trees: Record<string, TreeNode[]>,
  q: string,
): Record<string, TreeNode[]> {
  const result: Record<string, TreeNode[]> = {};
  for (const [topFolder, nodes] of Object.entries(trees)) {
    const topMatched = nameMatches(topFolder, q);
    const kept = filterTree(nodes, q, topMatched);
    if (topMatched || kept.length > 0) result[topFolder] = kept;
  }
  return result;
}

/**
 * Every folder key (top-level and nested) that matches the filter: folders
 * whose name matches (with everything beneath them) and folders with a
 * matching node beneath them.
 */
export function foldersContainingMatches(
  trees: Record<string, TreeNode[]>,
  q: string,
): Set<string> {
  const filtered = filterTrees(trees, q);
  return existingFolderKeys(Object.keys(filtered), filtered);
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
