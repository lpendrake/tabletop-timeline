import { useMemo, useRef } from 'react';
import {
  folderColor,
  tabKey,
  isFileKind,
  NOTE_DRAG_MIME,
  type FileKind,
  type FileState,
  type NoteEntry,
  type OpenTab,
  type TreeNode,
} from '../types.ts';
import { useTranslation } from '../../i18n';
import { HighlightedText } from '../../shared/search/highlighted-text.tsx';
import {
  filterTrees,
  foldersContainingMatches,
  nodeDisplayName,
} from '../domain/folder-expansion.ts';
import { useScrollActiveRowIntoView } from '../hooks/use-scroll-active-row-into-view.ts';
import type { ContextMenuTarget } from './note-context-menu.tsx';

interface NoteDragPayload {
  folder: string;
  path: string;
  kind: 'file' | 'dir' | 'topfolder';
  displayName: string;
  /** Present for file nodes — used by the editor drop handler to insert a wiki-link. */
  id?: string;
  fileKind?: FileKind;
}

interface CreatingCtx {
  folder: string;
  subdir?: string;
}

interface FolderSidebarProps {
  // Data
  folders: string[];
  folderFiles: Record<string, NoteEntry[] | null>;
  folderTrees: Record<string, TreeNode[]>;
  openFiles: Record<string, FileState>;
  activeTab: OpenTab | null;

  // UI state
  filter: string;
  openFolderPaths: ReadonlySet<string>;
  creatingIn: CreatingCtx | null;
  creatingDirIn: CreatingCtx | null;
  newFolderMode: boolean;
  renamingKey: string | null;
  dragTarget: string | null;

  // Setters
  setFilter: (v: string) => void;
  setCreatingIn: (v: CreatingCtx | null) => void;
  setCreatingDirIn: (v: CreatingCtx | null) => void;
  setNewFolderMode: (v: boolean) => void;
  setRenamingKey: (v: string | null) => void;
  setDragTarget: React.Dispatch<React.SetStateAction<string | null>>;
  setContextMenu: (target: ContextMenuTarget | null) => void;

  // Handlers
  onToggleFolder: (folderPath: string, topFolder: string) => Promise<void>;
  onOpenFile: (folder: string, path: string, fileKind?: FileKind) => void;
  onMove: (srcFolder: string, srcPath: string, destFolder: string, destSubdir?: string) => void;
  onCreateFolder: (name: string) => Promise<void>;
  onRenameFolder: (oldName: string, newName: string) => Promise<void>;
  onRename: (folder: string, path: string, newName: string) => Promise<void>;
  onCommitNewFileInFolder: (ctx: CreatingCtx, name: string) => Promise<void>;
  onCommitNewDirInFolder: (ctx: CreatingCtx, name: string) => Promise<void>;
}

export function FolderSidebar(props: FolderSidebarProps) {
  const {
    folders,
    folderFiles,
    folderTrees,
    openFiles,
    activeTab,
    filter,
    openFolderPaths,
    creatingIn,
    creatingDirIn,
    newFolderMode,
    renamingKey,
    dragTarget,
    setFilter,
    setCreatingIn,
    setCreatingDirIn,
    setNewFolderMode,
    setRenamingKey,
    setDragTarget,
    setContextMenu,
    onToggleFolder,
    onOpenFile,
    onMove,
    onCreateFolder,
    onRenameFolder,
    onRename,
    onCommitNewFileInFolder,
    onCommitNewDirInFolder,
  } = props;
  const { t } = useTranslation();

  const q = filter.toLowerCase().trim();
  const filteredTrees = useMemo(
    () => (q ? filterTrees(folderTrees, q) : folderTrees),
    [folderTrees, q],
  );
  const matches = useMemo(
    () => (q ? foldersContainingMatches(folderTrees, q) : null),
    [folderTrees, q],
  );
  const isFolderOpen = (key: string) => openFolderPaths.has(key) || (matches?.has(key) ?? false);
  const treeRef = useRef<HTMLDivElement>(null);
  useScrollActiveRowIntoView(treeRef, activeTab ? tabKey(activeTab) : null);

  function renderTreeNode(node: TreeNode, topFolder: string, depth: number): React.ReactNode {
    const indent = depth * 12;
    if (node.kind === 'file') {
      const isAsset = node.fileKind === 'asset';
      const isUnsupported = node.fileKind === 'unsupported';
      const isActive = activeTab?.folder === topFolder && activeTab.path === node.path;
      const file = openFiles[`${topFolder}/${node.path}`];
      const isRenaming = renamingKey === `${topFolder}/${node.path}`;
      const displayName = nodeDisplayName(node);
      const dragPayload: NoteDragPayload = {
        folder: topFolder,
        path: node.path,
        kind: 'file',
        displayName,
        id: node.id,
        fileKind: node.fileKind,
      };
      return (
        <button
          key={node.path}
          className={`file-row${isAsset ? ' is-asset' : ''}${isUnsupported ? ' is-unsupported' : ''}${isActive ? ' is-active' : ''}`}
          style={
            {
              '--kind-color': folderColor(topFolder),
              paddingLeft: 8 + indent,
            } as React.CSSProperties
          }
          aria-current={isActive ? 'page' : undefined}
          draggable
          onClick={() => onOpenFile(topFolder, node.path, node.fileKind)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
              kind: 'file',
              folder: topFolder,
              path: node.path,
              id: node.id,
              fileKind: node.fileKind,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          onDragStart={(e) => {
            e.dataTransfer.setData(NOTE_DRAG_MIME, JSON.stringify(dragPayload));
            e.dataTransfer.setData('text/plain', dragPayload.displayName);
            e.dataTransfer.effectAllowed = 'copyMove';
          }}
          onDragEnd={() => setDragTarget(null)}
        >
          <span
            className={`file-dot${isAsset ? ' is-asset' : ''}${isUnsupported ? ' is-unsupported' : ''}`}
          />
          {isRenaming ? (
            <input
              className="new-file-input"
              autoFocus
              defaultValue={displayName}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                  return;
                }
                if (e.key === 'Escape') {
                  e.currentTarget.dataset.cancelled = '1';
                  setRenamingKey(null);
                }
              }}
              onBlur={(e) => {
                if (e.currentTarget.dataset.cancelled) return;
                onRename(topFolder, node.path, e.target.value);
              }}
            />
          ) : (
            <span className="file-name">
              <HighlightedText text={displayName} query={q} />
            </span>
          )}
          {file?.dirty && !isRenaming && <span className="file-dirty">●</span>}
        </button>
      );
    }
    const dirKey = `${topFolder}/${node.path}`;
    const isOpen = isFolderOpen(dirKey);
    const isDragOver = dragTarget === dirKey;
    const isRenaming = renamingKey === dirKey;
    const dragPayload: NoteDragPayload = {
      folder: topFolder,
      path: node.path,
      kind: 'dir',
      displayName: node.name,
    };
    return (
      <div key={node.path} className="sidebar-folder">
        <button
          className={`folder-row${isOpen ? ' is-open' : ''}${isDragOver ? ' is-drag-over' : ''}${q ? ' is-filtering' : ''}`}
          style={{ paddingLeft: 4 + indent } as React.CSSProperties}
          draggable
          onClick={q ? undefined : () => onToggleFolder(dirKey, topFolder)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
              kind: 'dir',
              folder: topFolder,
              path: node.path,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          onDragStart={(e) => {
            e.dataTransfer.setData(NOTE_DRAG_MIME, JSON.stringify(dragPayload));
            e.dataTransfer.setData('text/plain', node.name);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => setDragTarget(null)}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(NOTE_DRAG_MIME)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            setDragTarget(dirKey);
          }}
          onDragLeave={() => setDragTarget((prev) => (prev === dirKey ? null : prev))}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragTarget(null);
            const raw = e.dataTransfer.getData(NOTE_DRAG_MIME);
            if (!raw) return;
            const p: NoteDragPayload = JSON.parse(raw);
            onMove(p.folder, p.path, topFolder, node.path);
          }}
        >
          <span className="folder-caret">{isOpen ? '▾' : '▸'}</span>
          {isRenaming ? (
            <input
              className="new-file-input"
              autoFocus
              defaultValue={node.name}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                  return;
                }
                if (e.key === 'Escape') {
                  e.currentTarget.dataset.cancelled = '1';
                  setRenamingKey(null);
                }
              }}
              onBlur={(e) => {
                if (e.currentTarget.dataset.cancelled) return;
                onRename(topFolder, node.path, e.target.value);
              }}
            />
          ) : (
            <span className="folder-name">
              <HighlightedText text={node.name} query={q} />/
            </span>
          )}
        </button>
        {isOpen && (
          <div className="folder-children">
            {node.children.map((child) => renderTreeNode(child, topFolder, depth + 1))}
            {creatingDirIn?.folder === topFolder && creatingDirIn.subdir === node.path && (
              <div
                className="new-file-row"
                style={{ paddingLeft: 8 + (depth + 1) * 12 } as React.CSSProperties}
              >
                <span className="folder-caret">▸</span>
                <input
                  className="new-file-input"
                  autoFocus
                  placeholder={t('notes:sidebar.folderNamePlaceholder')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter')
                      onCommitNewDirInFolder(creatingDirIn, e.currentTarget.value);
                    if (e.key === 'Escape') setCreatingDirIn(null);
                  }}
                  onBlur={(e) => onCommitNewDirInFolder(creatingDirIn!, e.target.value)}
                />
              </div>
            )}
            {creatingIn?.folder === topFolder && creatingIn.subdir === node.path && (
              <div
                className="new-file-row"
                style={{ paddingLeft: 8 + (depth + 1) * 12 } as React.CSSProperties}
              >
                <span
                  className="file-dot"
                  style={{ '--kind-color': folderColor(topFolder) } as React.CSSProperties}
                />
                <input
                  className="new-file-input"
                  autoFocus
                  placeholder={t('notes:sidebar.newNoteTitlePlaceholder')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter')
                      onCommitNewFileInFolder(creatingIn, e.currentTarget.value);
                    if (e.key === 'Escape') setCreatingIn(null);
                  }}
                  onBlur={(e) => onCommitNewFileInFolder(creatingIn!, e.target.value)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="notes-sidebar">
      <div className="sidebar-header">
        <input
          className="sidebar-filter"
          placeholder={t('notes:sidebar.filterPlaceholder')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="sidebar-tree" data-testid="notes-sidebar-tree" ref={treeRef}>
        {folders
          .filter((folder) => !matches || matches.has(folder))
          .map((folder) => {
            const isOpen = isFolderOpen(folder);
            const entries = folderFiles[folder];
            const count = entries ? entries.filter((e) => isFileKind(e.kind)).length : '…';
            const tree = filteredTrees[folder] ?? [];
            const isDragOver = dragTarget === folder;
            const topDragPayload: NoteDragPayload = {
              folder,
              path: '',
              kind: 'topfolder',
              displayName: folder,
            };
            return (
              <div key={folder} className="sidebar-folder">
                <button
                  className={`folder-row${isOpen ? ' is-open' : ''}${isDragOver ? ' is-drag-over' : ''}${q ? ' is-filtering' : ''}`}
                  style={{ '--kind-color': folderColor(folder) } as React.CSSProperties}
                  draggable
                  onClick={q ? undefined : () => onToggleFolder(folder, folder)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({ kind: 'topfolder', folder, x: e.clientX, y: e.clientY });
                  }}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(NOTE_DRAG_MIME, JSON.stringify(topDragPayload));
                    e.dataTransfer.setData('text/plain', folder);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setDragTarget(null)}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes(NOTE_DRAG_MIME)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    setDragTarget(folder);
                  }}
                  onDragLeave={() => setDragTarget((prev) => (prev === folder ? null : prev))}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragTarget(null);
                    const raw = e.dataTransfer.getData(NOTE_DRAG_MIME);
                    if (!raw) return;
                    const p: NoteDragPayload = JSON.parse(raw);
                    if (p.kind !== 'topfolder') onMove(p.folder, p.path, folder);
                  }}
                >
                  <span className="folder-caret">{isOpen ? '▾' : '▸'}</span>
                  {renamingKey === folder ? (
                    <input
                      className="new-file-input"
                      autoFocus
                      defaultValue={folder}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.currentTarget.dataset.cancelled = '1';
                          setRenamingKey(null);
                        }
                      }}
                      onBlur={(e) => {
                        if (e.currentTarget.dataset.cancelled) return;
                        onRenameFolder(folder, e.target.value);
                      }}
                    />
                  ) : (
                    <>
                      <span className="folder-name">
                        <HighlightedText text={folder} query={q} />/
                      </span>
                      <span className="folder-count">{count}</span>
                    </>
                  )}
                  <span
                    className="folder-add"
                    title={t('notes:sidebar.newIn', { folder })}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isOpen) {
                        onToggleFolder(folder, folder).then(() => setCreatingIn({ folder }));
                      } else {
                        setCreatingIn({ folder });
                      }
                    }}
                  >
                    +
                  </span>
                </button>
                {isOpen && (
                  <div className="folder-children">
                    {entries === null ? (
                      <div
                        className="file-row"
                        style={{
                          color: 'var(--theme-text-muted)',
                          fontStyle: 'italic',
                          cursor: 'default',
                        }}
                      >
                        {t('notes:sidebar.loading')}
                      </div>
                    ) : (
                      tree.map((node) => renderTreeNode(node, folder, 0))
                    )}
                    {creatingDirIn?.folder === folder && !creatingDirIn.subdir && (
                      <div className="new-file-row">
                        <span className="folder-caret">▸</span>
                        <input
                          className="new-file-input"
                          autoFocus
                          placeholder={t('notes:sidebar.folderNamePlaceholder')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter')
                              onCommitNewDirInFolder(creatingDirIn, e.currentTarget.value);
                            if (e.key === 'Escape') setCreatingDirIn(null);
                          }}
                          onBlur={(e) => onCommitNewDirInFolder(creatingDirIn!, e.target.value)}
                        />
                      </div>
                    )}
                    {creatingIn?.folder === folder && !creatingIn.subdir && (
                      <div className="new-file-row">
                        <span
                          className="file-dot"
                          style={{ '--kind-color': folderColor(folder) } as React.CSSProperties}
                        />
                        <input
                          className="new-file-input"
                          autoFocus
                          placeholder={t('notes:sidebar.newNoteTitlePlaceholder')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter')
                              onCommitNewFileInFolder(creatingIn, e.currentTarget.value);
                            if (e.key === 'Escape') setCreatingIn(null);
                          }}
                          onBlur={(e) => onCommitNewFileInFolder(creatingIn!, e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        {newFolderMode ? (
          <div className="new-folder-row">
            <input
              className="new-folder-input"
              autoFocus
              placeholder={t('notes:sidebar.folderNamePlaceholder')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onCreateFolder(e.currentTarget.value);
                if (e.key === 'Escape') setNewFolderMode(false);
              }}
              onBlur={(e) => onCreateFolder(e.target.value)}
            />
          </div>
        ) : (
          <button className="new-folder-btn" onClick={() => setNewFolderMode(true)}>
            {t('notes:sidebar.newFolder')}
          </button>
        )}
      </div>
    </aside>
  );
}
