import {
  getSystemTrack,
  type TrackKind,
  type TrackLibrary,
  type TrackSpec,
} from '../../../../shared/relationships';
import type { EntityIndexEntry } from '../../../../shared/entity-index-entry';
import { draftFromSpec, type TrackDraft } from './track-draft';
import type { PreviewSample } from './track-preview';
import type { TrackRow } from './track-list';
import { t } from '../../../../shared/i18n';
import type { ConfirmOptions } from '../../../shared/confirm-dialog/confirm-provider';

/** The open track editor. */
export interface EditorState {
  draft: TrackDraft;
  /** Bumped by each save so the editor remounts from the saved track. */
  version: number;
}

/** The track kinds in the order they are offered. */
export const TRACK_KINDS: readonly TrackKind[] = ['numeric', 'ordinal', 'categorical'];

export function kindLabel(kind: TrackKind): string {
  return t(`settings:trackKinds.${kind}`);
}

export function trackKindOptions(): { value: TrackKind; label: string }[] {
  return TRACK_KINDS.map((value) => ({ value, label: kindLabel(value) }));
}

export function discardChanges(): ConfirmOptions {
  return {
    title: t('settings:tracks.discardTitle'),
    message: t('settings:tracks.discardMessage'),
    confirmLabel: t('common:discard'),
  };
}

export function deleteFailed() {
  return { message: t('settings:tracks.deleteFailed') };
}

export function toggleFailed(enabled: boolean) {
  return {
    message: enabled ? t('settings:tracks.turnOnFailed') : t('settings:tracks.turnOffFailed'),
  };
}

/** The warning before saving a track other campaigns use. */
export function saveWarningMessage(count: number): string {
  return t('settings:tracks.saveWarning', { count });
}

export function deleteConfirmation(name: string, count: number): ConfirmOptions {
  return {
    danger: true,
    title: t('settings:tracks.deleteTitle', { name }),
    message:
      count > 0 ? t('settings:tracks.deleteInUse', { count }) : t('settings:tracks.deleteUnused'),
    confirmLabel: t('common:delete'),
  };
}

/** The label of a row's edit button: a built-in (Relationship tags) only has its options to edit. */
export function editActionLabel(row: TrackRow): string {
  return row.builtIn
    ? t('settings:tracks.editOptionsAriaLabel', { name: row.name })
    : t('settings:tracks.editAriaLabel', { name: row.name });
}

/** The spec the editor opens for a track: the system spec of a built-in, else the custom one. */
export function editorSpec(library: TrackLibrary, id: string): TrackSpec | undefined {
  return getSystemTrack(id) ?? library.custom.find((track) => track.id === id);
}

/** The editor after a save, remounted from the track as `library` (what main stored) holds it; closed if the track is gone. */
export function editorAfterSave(
  library: TrackLibrary,
  id: string,
  current: EditorState | null,
): EditorState | null {
  const spec = editorSpec(library, id);
  return spec
    ? { draft: draftFromSpec(spec, library), version: (current?.version ?? 0) + 1 }
    : null;
}

/** Where the open editor goes: under its track's row once the track is listed, else below the list (a new or cloned draft). */
export function editorPlacement(
  editing: EditorState | null,
  rows: readonly TrackRow[],
): { editorRowId: string | null; editorBelowList: boolean } {
  if (!editing) return { editorRowId: null, editorBelowList: false };
  const id = editing.draft.id;
  return rows.some((row) => row.id === id)
    ? { editorRowId: id, editorBelowList: false }
    : { editorRowId: null, editorBelowList: true };
}

/** Two notes to stand in as holder and observer in previews, the default holder as holder when it is a note; null with fewer than two notes. */
export function pickPreviewSample(
  entityIndex: readonly EntityIndexEntry[],
  defaultHolderId: string | null,
): PreviewSample | null {
  const notes = entityIndex.filter((e) => e.type === 'note');
  const holder = notes.find((n) => n.id === defaultHolderId) ?? notes[0];
  const observer = notes.find((n) => n.id !== holder?.id);
  return holder && observer ? { holder: holder.id, observer: observer.id } : null;
}
