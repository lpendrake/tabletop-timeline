/**
 * The event editor's save status. A save writes a snapshot of the buffer, and
 * edits can land while it is writing: 'saving' while a write is in flight,
 * 'dirty' when the buffer holds edits that are not on disk, 'saved' (briefly,
 * then 'clean') only when the disk matches the buffer.
 */
export type SaveState = 'clean' | 'dirty' | 'saving' | 'error' | 'saved';

/** Status after an edit. A write in flight stays 'saving'; when it finishes,
 *  `statusAfterSave` reports the edit as 'dirty'. */
export function statusAfterEdit(state: SaveState): SaveState {
  return state === 'saving' ? state : 'dirty';
}

/**
 * Status once a save of `written` has finished, given the buffer the editor
 * holds now. Buffers are compared by identity: every edit makes a new one.
 */
export function statusAfterSave<T>(written: T, current: T): 'saved' | 'dirty' {
  return Object.is(written, current) ? 'saved' : 'dirty';
}
