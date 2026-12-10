/**
 * Writes the event editor's buffer to disk: autosave, saves the user asks
 * for, and delete. Writes and the delete run one at a time, each reading the
 * filename and mtime the previous one left, so none uses a stale mtime or
 * races a renaming save. Non-React: the editor component only wires it up.
 */
import { timelinePort, ConflictError, FilenameConflictError } from '../data/ports';
import { createSaveChain, createSaveQueue } from '../../shared/save-queue';
import { bufferToFrontmatter, deriveFilename, validateBuffer, type EditorBuffer } from './domain';
import { statusAfterEdit, statusAfterSave, type SaveState } from './domain/save-status';

export type ConflictPending = { kind: 'save' } | { kind: 'delete' };

export const AUTOSAVE_DELAY_MS = 500;
const SAVED_BANNER_MS = 900;

export interface SaveOptions {
  /** Ctrl+Enter / Close: close the editor as soon as the save succeeds (no banner delay). */
  closeAfterSave?: boolean;
  /** Autosave: no error UI on failure; back to clean after a brief banner. */
  silent?: boolean;
  /** Overwrite after a conflict: the mtime the file has now. */
  overrideMtime?: string;
}

export interface EventSaverDeps {
  campaignPath: string;
  filename: string;
  /** The buffer the editor holds now. Every edit makes a new buffer object. */
  getBuffer: () => EditorBuffer;
  setSaveState: (update: SaveState | ((state: SaveState) => SaveState)) => void;
  setErrorMessage: (message: string | null) => void;
  setConflictPending: (conflict: ConflictPending | null) => void;
  /** The parent's callbacks, read when they are called. */
  callbacks: () => {
    /** After every successful write, with the filename the event now has. */
    onPersisted: (filename: string) => void;
    /** A save that closes the editor has finished. */
    onSaved: () => void;
    onDeleted: () => void;
  };
}

export interface EventSaver {
  /** The event as loaded from disk. */
  loaded(buffer: EditorBuffer, lastModified: string): void;
  /** The filename the event has on disk now (a save can rename it). */
  filename(): string;
  /** Whether the buffer holds edits that are not on disk. */
  hasUnsavedChanges(): boolean;
  /** Updates the status for an edit to the buffer. */
  edited(): void;
  scheduleAutosave(): void;
  /** Writes now if an autosave is pending. */
  flushAutosave(): void;
  /** Queues a write of the buffer as it is when the write starts. Cancels a pending autosave. */
  save(opts?: SaveOptions): Promise<void>;
  /** Queues the delete. Nothing is written after a delete succeeds. */
  delete(overrideMtime?: string): Promise<void>;
  /** The editor is going away: write any unsaved edit. */
  dispose(): void;
}

export function createEventSaver(deps: EventSaverDeps): EventSaver {
  const chain = createSaveChain();
  const autosave = createSaveQueue<true>(() => void save({ silent: true }), AUTOSAVE_DELAY_MS);
  let filename = deps.filename;
  let lastModified: string | null = null;
  let saved = deps.getBuffer();
  let deleted = false;
  // Separate timers, so an autosave's banner never replaces a Ctrl+S close.
  let cleanTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  async function write(opts: SaveOptions): Promise<void> {
    if (deleted) return;
    const current = deps.getBuffer();
    if (current === saved) {
      // Already written by an earlier save in the chain.
      if (opts.silent) return;
      if (opts.closeAfterSave) {
        deps.callbacks().onSaved();
        return;
      }
    }
    const validationError = validateBuffer(current);
    if (validationError) {
      if (opts.silent) return;
      deps.setErrorMessage(validationError);
      deps.setSaveState('error');
      return;
    }

    deps.setSaveState('saving');
    try {
      const result = await timelinePort.updateEvent(
        deps.campaignPath,
        filename,
        bufferToFrontmatter(current),
        current.body,
        (opts.overrideMtime ?? lastModified)!,
        deriveFilename(current),
      );
      filename = result.event.filename;
      lastModified = result.lastModified;
      saved = current;
      deps.callbacks().onPersisted(filename);
      deps.setConflictPending(null);
      const status = statusAfterSave(current, deps.getBuffer());
      deps.setSaveState(status);

      if (status === 'dirty') {
        // Edited while this was writing. The edit's autosave is already
        // queued; a save the user asked for writes it now.
        if (!opts.silent) await write({ closeAfterSave: opts.closeAfterSave });
      } else if (opts.closeAfterSave) {
        deps.callbacks().onSaved();
      } else if (opts.silent) {
        if (cleanTimer !== null) clearTimeout(cleanTimer);
        cleanTimer = setTimeout(
          () => deps.setSaveState((s) => (s === 'saved' ? 'clean' : s)),
          SAVED_BANNER_MS,
        );
      } else if (closeTimer === null) {
        // Manual save (Ctrl+S): banner, then close. Typing during the banner
        // is written by the close's unmount save.
        closeTimer = setTimeout(() => deps.callbacks().onSaved(), SAVED_BANNER_MS);
      }
    } catch (err) {
      if (err instanceof FilenameConflictError) {
        deps.setSaveState('error');
        deps.setErrorMessage(err.message);
        return;
      }
      if (err instanceof ConflictError) {
        deps.setSaveState('dirty');
        // An autosave conflict stays quiet so the user can resolve it on a manual save.
        if (!opts.silent) deps.setConflictPending({ kind: 'save' });
        return;
      }
      if (opts.silent) {
        deps.setSaveState('dirty');
        return;
      }
      deps.setSaveState('error');
      deps.setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  }

  async function remove(overrideMtime?: string): Promise<void> {
    deleted = true;
    deps.setSaveState('saving');
    try {
      await timelinePort.deleteEvent(deps.campaignPath, filename, (overrideMtime ?? lastModified)!);
      deps.setConflictPending(null);
      deps.callbacks().onDeleted();
    } catch (err) {
      deleted = false;
      if (err instanceof ConflictError) {
        deps.setSaveState('dirty');
        deps.setConflictPending({ kind: 'delete' });
        return;
      }
      deps.setSaveState('error');
      deps.setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  }

  function save(opts: SaveOptions = {}): Promise<void> {
    autosave.cancel();
    return chain.run(() => write(opts));
  }

  const hasUnsavedChanges = () => deps.getBuffer() !== saved;

  return {
    loaded(buffer, mtime) {
      saved = buffer;
      lastModified = mtime;
    },
    filename: () => filename,
    hasUnsavedChanges,
    edited() {
      deps.setSaveState(statusAfterEdit);
      deps.setErrorMessage(null);
    },
    scheduleAutosave: () => autosave.schedule(true),
    flushAutosave: () => autosave.flush(),
    save,
    delete(overrideMtime) {
      // A deleted event must not be written back by an autosave.
      autosave.cancel();
      return chain.run(() => remove(overrideMtime));
    },
    dispose() {
      if (cleanTimer !== null) clearTimeout(cleanTimer);
      if (closeTimer !== null) clearTimeout(closeTimer);
      autosave.cancel();
      if (hasUnsavedChanges()) void save({ silent: true });
    },
  };
}
