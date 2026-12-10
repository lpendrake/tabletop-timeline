import { useState, useReducer, useEffect, useCallback, useMemo, useRef } from 'react';
import { notesData } from '../data';
import { slugify } from '../domain/slugify';
import { parseNotePath } from '../domain/open-note-by-path';
import { suggestLinks as suggestLinksDomain } from '../../shared/suggest-links';
import {
  resolveLinkById,
  resolveMarkdownHref,
  findEntityIdByNotePath,
} from '../domain/link-resolution';
import { scanFolderContents } from '../scan-folder';
import {
  removeFileFromFolderFiles,
  removeFolderFromFolderFiles,
  renameFileInFolderFiles,
  renameFileInOpenFiles,
  renameFolderInFolderFiles,
  renameFolderInOpenFiles,
  computeRenamedPath,
} from '../domain/file-ops';
import { tabsReducer, type TabsState } from '../domain/tabs-reducer';
import { loadNote } from '../load-note';
import { useSaveSync } from './useSaveSync';
import { useFolderTree } from './useFolderTree';
import { addCreatedNoteToFolderFiles, addFolderForCreatedNote } from '../domain/created-note-state';
import {
  existingFolderKeys,
  folderKeysToReveal,
  openFoldersToSetting,
  pruneOpenFolders,
  revealTabFolders,
} from '../domain/folder-expansion';
import { createOpenFoldersSaver, loadOpenFolders } from '../open-folders-settings';
import { entityFromCreatedNote } from '../domain/entity-from-created-note';
import { createNoteInFolder } from '../create-note-in-folder';
import type { CreatedNote } from '../create-note';
import {
  tabKey,
  isEditableNote,
  type FileKind,
  type NoteEntry,
  type OpenTab,
  type FileState,
  type Toast,
  type ConfirmState,
} from '../types';
import type { EntityIndexEntry } from '../../../types/global';
import { applyEntityDelta } from '../../../shared/entity-labels';
import type { ContextMenuTarget } from '../components/note-context-menu';
import { t } from '../../../shared/i18n';

interface NotesControllerOptions {
  campaignId: string;
  campaignPath: string;
  onOpenEvent?: (filename: string) => void;
}

export function useNotesController({
  campaignId,
  campaignPath,
  onOpenEvent,
}: NotesControllerOptions) {
  // ---- Data ----
  const [folders, setFolders] = useState<string[]>([]);
  const [folderFiles, setFolderFiles] = useState<Record<string, NoteEntry[] | null>>({});
  const [openFiles, setOpenFiles] = useState<Record<string, FileState>>({});
  const [entityIndex, setEntityIndex] = useState<EntityIndexEntry[]>([]);

  // ---- Tabs ----
  const [tabsState, dispatch] = useReducer(tabsReducer, campaignId, (id): TabsState => {
    try {
      return {
        tabs: JSON.parse(localStorage.getItem(`${id}:notes:tabs`) ?? '[]'),
        activeTab: JSON.parse(localStorage.getItem(`${id}:notes:active-tab`) ?? 'null'),
      };
    } catch {
      return { tabs: [], activeTab: null };
    }
  });
  const { tabs, activeTab } = tabsState;

  // ---- Sidebar ----
  const [openFolderPaths, setOpenFolderPaths] = useState<ReadonlySet<string>>(new Set());
  // Pruning waits for every top-level folder's tree and the stored folders' read; saving also
  // needs that read to have succeeded, so a failed read never overwrites what is stored.
  const [treesLoaded, setTreesLoaded] = useState(false);
  const [openFoldersLoaded, setOpenFoldersLoaded] = useState(false);
  const [openFoldersSaveable, setOpenFoldersSaveable] = useState(false);
  const prunedRef = useRef(false);
  const [filter, setFilter] = useState('');
  const [creatingIn, setCreatingIn] = useState<{ folder: string; subdir?: string } | null>(null);
  const [creatingDirIn, setCreatingDirIn] = useState<{ folder: string; subdir?: string } | null>(
    null,
  );
  const [newFolderMode, setNewFolderMode] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuTarget | null>(null);
  const [labelEditorTarget, setLabelEditorTarget] = useState<{
    entityId: string;
    target: 'tagLabel' | 'linkLabel';
  } | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<string | null>(null);

  // ---- UI ----
  const [renderMode, setRenderMode] = useState<'live' | 'source'>('live');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const pushToast = useCallback((message: string, isError = false) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, message, isError }]);
    if (!isError) {
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3000);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const { savingState, setSavingState, savedAt, setSavedAt, saveNow } = useSaveSync({
    openFiles,
    setOpenFiles,
    setFolderFiles,
    pushToast,
    campaignPath,
  });

  const ensureLoaded = useCallback(
    (folder: string, path: string) => {
      const key = `${folder}/${path}`;
      setOpenFiles((prev) => {
        if (prev[key] && (prev[key].content !== null || prev[key].loading)) return prev;

        loadNote(`${campaignPath}/notes/${folder}/${path}`)
          .then(({ frontmatter, body }) => {
            setOpenFiles((p) => ({
              ...p,
              [key]: { content: body, frontmatter, dirty: false, loading: false },
            }));
          })
          .catch((err) => {
            pushToast(t('notes:toasts.loadNoteFailed', { key, detail: String(err) }), true);
            setOpenFiles((p) => ({
              ...p,
              [key]: { content: '', frontmatter: '', dirty: false, loading: false },
            }));
          });
        return { ...prev, [key]: { content: null, frontmatter: '', dirty: false, loading: true } };
      });
    },
    [campaignPath, pushToast],
  );

  const activeTabRef = useRef<OpenTab | null>(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const scanFolderContentsForCampaign = useCallback(
    (folder: string, index: EntityIndexEntry[]) => scanFolderContents(campaignPath, folder, index),
    [campaignPath],
  );

  // ---- Bootstrap ----
  useEffect(() => {
    const bootstrap = async () => {
      try {
        const notesDir = `${campaignPath}/notes`;
        await notesData.ensureNoteDirectories(notesDir);
        const entries = await notesData.listFolder(notesDir);
        const folderNames = entries.filter((e) => e.isDirectory).map((e) => e.name);
        setFolders(folderNames);

        const index = await notesData.getEntityIndex(campaignPath);
        setEntityIndex(index);

        // Scan each folder from the filesystem so empty dirs and unrecognised
        // files appear in the sidebar alongside notes and assets.
        const scanned = await Promise.all(
          folderNames.map(async (f) => [f, await scanFolderContentsForCampaign(f, index)] as const),
        );
        setFolderFiles(Object.fromEntries(scanned));
        setTreesLoaded(true);

        // Use the ref so activeTab isn't a dep (adding it would re-bootstrap on every tab switch).
        const tab = activeTabRef.current;
        if (tab && isEditableNote(tab.fileKind)) {
          ensureLoaded(tab.folder, tab.path);
        }
      } catch (err) {
        pushToast(t('notes:toasts.bootstrapFailed', { detail: String(err) }), true);
      }
    };
    bootstrap();
  }, [campaignPath, scanFolderContentsForCampaign, ensureLoaded, pushToast]);

  // ---- Open folders: restore from campaign settings ----
  useEffect(() => {
    let cancelled = false;
    loadOpenFolders(campaignPath).then((saved) => {
      if (cancelled) return;
      setOpenFolderPaths((prev) =>
        revealTabFolders(new Set([...prev, ...(saved ?? [])]), activeTabRef.current),
      );
      setOpenFoldersLoaded(true);
      setOpenFoldersSaveable(saved !== null);
    });
    return () => {
      cancelled = true;
    };
  }, [campaignPath]);

  // ---- A3: Live index delta listener ----
  useEffect(() => {
    const unsub = window.fsApi.onEntityDelta((delta) => {
      setEntityIndex((prev) => applyEntityDelta(prev, delta));
      if (delta.op === 'add' || delta.op === 'update') {
        const { entry } = delta;
        if (entry.type === 'note' || entry.type === 'asset') {
          const parts = entry.path.split('/'); // 'notes/folder/sub/file.ext'
          if (parts.length >= 3) {
            const folder = parts[1];
            const filePath = parts.slice(2).join('/');
            const kind = entry.type === 'asset' ? ('asset' as const) : ('note' as const);
            setFolderFiles((prev) => {
              if (!(folder in prev)) return prev; // folder not loaded — skip
              const existing = prev[folder] ?? [];
              const withoutOld = existing.filter((e) => e.path !== filePath);
              return {
                ...prev,
                [folder]: [
                  ...withoutOld,
                  { id: entry.id, path: filePath, title: entry.title, kind },
                ],
              };
            });
          }
        }
      } else if (delta.op === 'remove') {
        const relPath = delta.path;
        const parts = relPath.split('/');
        if (parts.length >= 3 && parts[0] === 'notes') {
          const folder = parts[1];
          const filePath = parts.slice(2).join('/');
          setFolderFiles((prev) => removeFileFromFolderFiles(prev, folder, filePath));
          dispatch({ type: 'close', folder, path: filePath });
        }
      }
    });
    return unsub;
  }, []); // stable subscription — all state updates use functional form

  // Load content whenever the active tab changes to a file not yet fetched.
  useEffect(() => {
    if (!activeTab || activeTab.fileKind === 'asset') return;
    ensureLoaded(activeTab.folder, activeTab.path);
  }, [activeTab, ensureLoaded]);

  // ---- Persist tabs to localStorage ----
  useEffect(() => {
    localStorage.setItem(`${campaignId}:notes:tabs`, JSON.stringify(tabsState.tabs));
    localStorage.setItem(`${campaignId}:notes:active-tab`, JSON.stringify(tabsState.activeTab));
  }, [tabsState, campaignId]);

  // ---- Global hotkeys ----
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        const at = activeTabRef.current;
        if (at) setSavingState((prev) => ({ ...prev, [tabKey(at)]: 'dirty' }));
        return;
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setSavingState]);

  // ---- Folder operations ----
  async function loadFolder(folder: string) {
    if (folderFiles[folder] !== undefined) return;
    setFolderFiles((prev) => ({ ...prev, [folder]: null }));
    try {
      const entries = await scanFolderContentsForCampaign(folder, entityIndex);
      setFolderFiles((prev) => ({ ...prev, [folder]: entries }));
    } catch (err) {
      pushToast(t('notes:toasts.loadFolderFailed', { folder, detail: String(err) }), true);
      setFolderFiles((prev) => ({ ...prev, [folder]: [] }));
    }
  }

  async function toggleFolder(folderPath: string, topLevel: string) {
    const wasOpen = openFolderPaths.has(folderPath);
    setOpenFolderPaths((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
    if (!wasOpen && topLevel === folderPath) await loadFolder(folderPath);
  }

  async function handleCreateFolder(name: string) {
    setNewFolderMode(false);
    const trimmed = name.trim();
    if (!trimmed) return;
    if (folders.includes(trimmed)) {
      pushToast(t('notes:toasts.folderExists', { name: trimmed }));
      return;
    }
    try {
      const folderPath = `${campaignPath}/notes/${trimmed}`;
      await notesData.mkdir(folderPath);
      setFolders((prev) => [...prev, trimmed].sort());
      setFolderFiles((prev) => ({ ...prev, [trimmed]: [] }));
      setOpenFolderPaths((prev) => new Set([...prev, trimmed]));
    } catch (err) {
      pushToast(t('notes:toasts.createFolderFailed', { detail: String(err) }), true);
    }
  }

  // ---- File operations ----
  async function openFile(folder: string, path: string, fileKind?: FileKind) {
    dispatch({ type: 'open', folder, path, fileKind });
    if (fileKind !== 'asset' && fileKind !== 'unsupported') ensureLoaded(folder, path);
  }

  async function openNoteByPath(campaignRelativePath: string) {
    const parsed = parseNotePath(campaignRelativePath);
    if (!parsed) return;
    await openFile(parsed.folder, parsed.path);
  }

  function handleContentChange(folder: string, path: string, content: string) {
    const key = `${folder}/${path}`;
    setOpenFiles((prev) => ({ ...prev, [key]: { ...prev[key], content, dirty: true } }));
    setSavingState((prev) => ({ ...prev, [key]: 'dirty' }));
  }

  function handleFrontmatterChange(folder: string, path: string, frontmatter: string) {
    const key = `${folder}/${path}`;
    setOpenFiles((prev) => ({ ...prev, [key]: { ...prev[key], frontmatter, dirty: true } }));
    setSavingState((prev) => ({ ...prev, [key]: 'dirty' }));
  }

  function closeTab(tab: OpenTab) {
    const key = tabKey(tab);
    const file = openFiles[key];
    if (file?.dirty) {
      setConfirm({
        title: t('notes:confirm.discardTitle'),
        message: t('notes:confirm.discardMessage', { path: tab.path }),
        confirmLabel: t('common:discard'),
        danger: true,
        onConfirm: () => doCloseTab(tab),
      });
    } else {
      doCloseTab(tab);
    }
  }

  function doCloseTab(tab: OpenTab) {
    dispatch({ type: 'close', folder: tab.folder, path: tab.path });
  }

  /**
   * Adds a note created from the editor's "New note…" menu action to the
   * sidebar and the entity index, without opening a tab or switching views
   * (the editor the user was typing in stays focused and in place).
   */
  const handleNoteCreatedFromEditor = useCallback((note: CreatedNote) => {
    setFolderFiles((prev) => addCreatedNoteToFolderFiles(prev, note) ?? prev);
    setFolders((prev) => addFolderForCreatedNote(prev, note));
    setOpenFolderPaths((prev) => new Set([...prev, ...folderKeysToReveal(note.folder)]));
    setEntityIndex((prev) =>
      applyEntityDelta(prev, { op: 'add', entry: entityFromCreatedNote(note) }),
    );
  }, []);

  async function commitNewFileInFolder(ctx: { folder: string; subdir?: string }, name: string) {
    setCreatingIn(null);
    try {
      const result = await createNoteInFolder({
        campaignPath,
        folder: ctx.folder,
        subdir: ctx.subdir,
        name,
        entityIndex,
      });
      if (!result) return;
      if (result.status === 'exists') {
        pushToast(result.message, true);
        return;
      }

      const { note } = result;
      setFolderFiles((prev) => addCreatedNoteToFolderFiles(prev, note) ?? prev);
      setFolders((prev) => addFolderForCreatedNote(prev, note));
      setEntityIndex((prev) =>
        applyEntityDelta(prev, { op: 'add', entry: entityFromCreatedNote(note) }),
      );

      const filePath = ctx.subdir ? `${ctx.subdir}/${note.filename}` : note.filename;
      await openFile(ctx.folder, filePath);
    } catch (err) {
      pushToast(t('notes:toasts.createFailed', { detail: String(err) }), true);
    }
  }

  async function commitNewDirInFolder(ctx: { folder: string; subdir?: string }, dirName: string) {
    setCreatingDirIn(null);
    const trimmed = dirName.trim();
    if (!trimmed) return;
    const slug = slugify(trimmed);
    const subdir = ctx.subdir ? `${ctx.subdir}/${slug}` : slug;

    try {
      const fullDirPath = `${campaignPath}/notes/${ctx.folder}/${subdir}`;
      await notesData.mkdir(fullDirPath);
      // Add the empty directory to the sidebar immediately as a 'dir' entry.
      setFolderFiles((prev) => {
        const existing = prev[ctx.folder] ?? [];
        return {
          ...prev,
          [ctx.folder]: [...existing, { id: '', path: subdir, title: slug, kind: 'dir' as const }],
        };
      });
      setOpenFolderPaths((prev) => {
        const next = new Set(prev);
        next.add(ctx.folder);
        if (ctx.subdir) next.add(`${ctx.folder}/${ctx.subdir}`);
        next.add(`${ctx.folder}/${subdir}`);
        return next;
      });
    } catch (err) {
      pushToast(t('notes:toasts.createDirectoryFailed', { detail: String(err) }), true);
    }
  }

  async function handleDeleteFile(folder: string, path: string) {
    const fullPath = `${campaignPath}/notes/${folder}/${path}`;
    setConfirm({
      title: t('notes:confirm.deleteNoteTitle'),
      message: t('notes:confirm.deleteNoteMessage', { path }),
      confirmLabel: t('common:delete'),
      danger: true,
      onConfirm: async () => {
        try {
          await notesData.deleteNote(fullPath);
          setFolderFiles((prev) => removeFileFromFolderFiles(prev, folder, path));
          dispatch({ type: 'close', folder, path });
          pushToast(t('notes:toasts.deleted', { path: `${folder}/${path}` }));
        } catch (err) {
          pushToast(t('notes:toasts.deleteFailed', { detail: String(err) }), true);
        }
      },
    });
  }

  async function handleDeleteFolder(folder: string) {
    const fullPath = `${campaignPath}/notes/${folder}`;
    setConfirm({
      title: t('notes:confirm.deleteFolderTitle'),
      message: t('notes:confirm.deleteFolderMessage', { folder }),
      confirmLabel: t('common:delete'),
      danger: true,
      onConfirm: async () => {
        try {
          await notesData.deleteNote(fullPath);
          setFolders((prev) => prev.filter((f) => f !== folder));
          setFolderFiles((prev) => removeFolderFromFolderFiles(prev, folder));
          dispatch({ type: 'close-folder', folder });
          pushToast(t('notes:toasts.deletedFolder', { name: folder }));
        } catch (err) {
          pushToast(t('notes:toasts.deleteFailed', { detail: String(err) }), true);
        }
      },
    });
  }

  async function handleRename(folder: string, path: string, newName: string) {
    setRenamingKey(null);
    const trimmed = newName.trim();
    const newPath = computeRenamedPath(path, trimmed);
    if (!newPath) return;

    try {
      const oldFullPath = `${campaignPath}/notes/${folder}/${path}`;
      const newFullPath = `${campaignPath}/notes/${folder}/${newPath}`;
      await notesData.renameNote(oldFullPath, newFullPath);

      setFolderFiles((prev) => renameFileInFolderFiles(prev, folder, path, newPath, trimmed));
      setOpenFiles((prev) => renameFileInOpenFiles(prev, folder, path, newPath));
      dispatch({ type: 'rename-file', folder, oldPath: path, newPath });

      pushToast(t('notes:toasts.renamed', { path: newPath }));
    } catch (err) {
      pushToast(t('notes:toasts.renameFailed', { detail: String(err) }), true);
    }
  }

  async function handleMove(
    srcFolder: string,
    srcPath: string,
    destFolder: string,
    destSubdir?: string,
  ) {
    const basename = srcPath.split('/').pop() ?? srcPath;
    const newPath = destSubdir ? `${destSubdir}/${basename}` : basename;
    if (srcFolder === destFolder && srcPath === newPath) return;

    try {
      const oldFullPath = `${campaignPath}/notes/${srcFolder}/${srcPath}`;
      const newFullPath = `${campaignPath}/notes/${destFolder}/${newPath}`;
      await notesData.renameNote(oldFullPath, newFullPath);

      pushToast(t('notes:toasts.moved', { path: `${destFolder}/${newPath}` }));
    } catch (err) {
      pushToast(t('notes:toasts.moveFailed', { detail: String(err) }), true);
    }
  }

  function handleOpenLink(id: string) {
    const resolved = resolveLinkById(entityIndex, id);
    if (resolved.kind === 'not-found') {
      pushToast(t('notes:toasts.noteNotFound', { id }), true);
      return;
    }
    if (resolved.kind === 'event') {
      if (!onOpenEvent) {
        pushToast(t('notes:toasts.cannotNavigateToEvent'), true);
        return;
      }
      onOpenEvent(resolved.filename);
      return;
    }
    openFile(resolved.folder, resolved.path).catch(() =>
      pushToast(t('notes:toasts.openLinkedNoteFailed'), true),
    );
  }

  function handleOpenLabelEditor(folder: string, path: string, target: 'tagLabel' | 'linkLabel') {
    const entityId = findEntityIdByNotePath(entityIndex, folder, path);
    if (!entityId) {
      pushToast(t('notes:toasts.entityNotFound'), true);
      return;
    }
    setLabelEditorTarget({ entityId, target });
  }

  function openMarkdownLink(rawUrl: string) {
    const match = resolveMarkdownHref(entityIndex, rawUrl);
    if (!match) {
      pushToast(t('notes:toasts.linkNotResolved', { url: rawUrl }), true);
      return;
    }
    handleOpenLink(match.id);
  }

  function suggestLinks(query: string) {
    return suggestLinksDomain(entityIndex, query);
  }

  async function handleRenameFolder(oldFolderName: string, newName: string) {
    setRenamingKey(null);
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldFolderName) return;

    try {
      const oldPath = `${campaignPath}/notes/${oldFolderName}`;
      const newPath = `${campaignPath}/notes/${trimmed}`;
      await notesData.renameNote(oldPath, newPath);

      setFolders((prev) => prev.map((f) => (f === oldFolderName ? trimmed : f)).sort());
      setFolderFiles((prev) => renameFolderInFolderFiles(prev, oldFolderName, trimmed));
      setOpenFiles((prev) => renameFolderInOpenFiles(prev, oldFolderName, trimmed));
      dispatch({ type: 'rename-folder', oldFolder: oldFolderName, newFolder: trimmed });

      pushToast(t('notes:toasts.renamedFolder', { name: trimmed }));
    } catch (err) {
      pushToast(t('notes:toasts.renameFolderFailed', { detail: String(err) }), true);
    }
  }

  // ---- Computed ----
  const folderTrees = useFolderTree(folders, folderFiles);
  const activeFile = activeTab ? openFiles[tabKey(activeTab)] : null;
  const activeKey = activeTab ? tabKey(activeTab) : null;

  // Forget stored open folders that no longer exist, once per mount. Pruning on every tree
  // change would drop a folder during the transient state of a rename or move.
  useEffect(() => {
    if (!treesLoaded || !openFoldersLoaded || prunedRef.current) return;
    prunedRef.current = true;
    const existing = existingFolderKeys(folders, folderTrees);
    setOpenFolderPaths((prev) => pruneOpenFolders(prev, existing));
  }, [treesLoaded, openFoldersLoaded, folders, folderTrees]);

  // Whichever file is open stays visible: its ancestor folders expand when it becomes active.
  useEffect(() => {
    setOpenFolderPaths((prev) => revealTabFolders(prev, activeTabRef.current));
  }, [activeKey]);

  // Remember the open folders per campaign, once the stored ones have been read and merged in.
  const openFoldersSaver = useMemo(() => createOpenFoldersSaver(campaignPath), [campaignPath]);
  useEffect(() => () => openFoldersSaver.flush(), [openFoldersSaver]);
  useEffect(() => {
    if (!openFoldersSaveable) return;
    openFoldersSaver.save(openFoldersToSetting(openFolderPaths));
  }, [openFolderPaths, openFoldersSaveable, openFoldersSaver]);

  async function handleSetRenderMode(mode: 'live' | 'source') {
    if (activeTab) await saveNow(tabKey(activeTab));
    setRenderMode(mode);
  }

  return {
    // Data
    folders,
    folderFiles,
    openFiles,
    entityIndex,
    // Tabs
    tabs,
    activeTab,
    // Sidebar state
    openFolderPaths,
    filter,
    creatingIn,
    creatingDirIn,
    newFolderMode,
    contextMenu,
    labelEditorTarget,
    renamingKey,
    dragTarget,
    // UI state
    renderMode,
    toasts,
    confirm,
    // Computed
    folderTrees,
    activeFile,
    savingState,
    savedAt,
    // Setters for UI-driven state
    setFilter,
    setCreatingIn,
    setCreatingDirIn,
    setNewFolderMode,
    setContextMenu,
    setLabelEditorTarget,
    setRenamingKey,
    setDragTarget,
    setOpenFolderPaths,
    setConfirm,
    setSavingState,
    setSavedAt,
    // Actions
    openFile,
    openNoteByPath,
    closeTab,
    handleContentChange,
    handleFrontmatterChange,
    handleSetRenderMode,
    loadFolder,
    toggleFolder,
    handleCreateFolder,
    commitNewFileInFolder,
    commitNewDirInFolder,
    handleDeleteFile,
    handleDeleteFolder,
    handleRename,
    handleRenameFolder,
    handleMove,
    handleOpenLink,
    handleOpenLabelEditor,
    openMarkdownLink,
    suggestLinks,
    handleNoteCreatedFromEditor,
    pushToast,
    dismissToast,
  };
}
