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

/** The open track editor. */
export interface EditorState {
  draft: TrackDraft;
  /** Bumped by each save so the editor remounts from the saved track. */
  version: number;
}

const KIND_LABELS: Record<TrackKind, string> = {
  numeric: 'Numeric',
  ordinal: 'Ordinal',
  categorical: 'Tags',
};

export const TRACK_KIND_OPTIONS: { value: TrackKind; label: string }[] = (
  Object.keys(KIND_LABELS) as TrackKind[]
).map((value) => ({ value, label: KIND_LABELS[value] }));

export function kindLabel(kind: TrackKind): string {
  return KIND_LABELS[kind];
}

/** "1 campaign" or "N campaigns". */
export function campaignCountPhrase(count: number): string {
  return count === 1 ? '1 campaign' : `${count} campaigns`;
}

export const DISCARD_CHANGES = {
  title: 'Discard unsaved changes?',
  message: 'The track has changes that are not saved. Discarding them cannot be undone.',
  confirmLabel: 'Discard',
};

export const DELETE_FAILED = { message: 'The track could not be deleted.' };

export function toggleFailed(enabled: boolean) {
  return { message: `The track could not be turned ${enabled ? 'on' : 'off'}.` };
}

/** The warning before saving a track other campaigns use. */
export function saveWarningMessage(count: number): string {
  return `Used by ${campaignCountPhrase(count)}. This changes the track in every campaign in this workspace.`;
}

export function deleteConfirmation(name: string, count: number) {
  return {
    danger: true,
    title: `Delete “${name}”?`,
    message:
      count > 0
        ? `In use by ${campaignCountPhrase(count)}. Its directives stay in your files and will show as errors.`
        : 'No campaign uses this track.',
    confirmLabel: 'Delete',
  };
}

/** The label of a row's edit button: a built-in (Relationship tags) only has its options to edit. */
export function editActionLabel(row: TrackRow): string {
  return row.builtIn ? `Edit options for ${row.name}` : `Edit ${row.name}`;
}

/** The spec the editor opens for a track: the system spec of a built-in, else the custom one. */
export function editorSpec(library: TrackLibrary, id: string): TrackSpec | undefined {
  return getSystemTrack(id) ?? library.custom.find((t) => t.id === id);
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
