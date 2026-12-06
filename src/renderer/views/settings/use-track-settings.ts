import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TrackKind, TrackSpec } from '../../../shared/relationships';
import { buildEntityLabelMap } from '../../../shared/entity-labels';
import type { EntityIndexEntry } from '../../../types/global';
import { notesData } from '../../notes/data';
import { relationshipsData } from '../../relationships/data';
import {
  useDisabledTracksContext,
  useRelationshipLibraryContext,
} from '../../relationships/library-context';
import { useConfirm } from '../../shared/confirm-dialog/confirm-provider';
import { draftFromSpec, newDraft, type TrackDraft } from './domain/track-draft';
import { trackRows, type TrackRow } from './domain/track-list';
import {
  editorAfterSave,
  editorPlacement,
  editorSpec,
  pickPreviewSample,
  type EditorState,
} from './domain/track-settings';
import {
  cloneDraft,
  confirmDiscard,
  deleteWithWarning,
  saveForEditor,
  setEnabledOrAlert,
} from './track-settings-actions';

interface Options {
  campaignPath: string;
  /** Tells the modal whether the open editor has unsaved changes. */
  onDirtyChange: (dirty: boolean) => void;
}

/** Wires the track list to the library, the port and the open editor; the decisions live in `track-settings-actions` and `domain/track-settings`. */
export function useTrackSettings({ campaignPath, onDirtyChange }: Options) {
  const library = useRelationshipLibraryContext();
  const disabledIds = useDisabledTracksContext();
  const { confirm, alert } = useConfirm();
  const rows = useMemo(() => trackRows(library, disabledIds), [library, disabledIds]);

  const [editing, setEditing] = useState<EditorState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newKind, setNewKind] = useState<TrackKind>('numeric');
  const [entityIndex, setEntityIndex] = useState<EntityIndexEntry[]>([]);
  const [holderId, setHolderId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    notesData.getEntityIndex(campaignPath).then((index) => {
      if (!cancelled) setEntityIndex(index);
    });
    relationshipsData.getDefaultHolder().then((id) => {
      if (!cancelled) setHolderId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [campaignPath]);

  const sample = useMemo(() => pickPreviewSample(entityIndex, holderId), [entityIndex, holderId]);
  const entityLabels = useMemo(() => buildEntityLabelMap(entityIndex), [entityIndex]);

  const handleDirtyChange = useCallback(
    (next: boolean) => {
      setDirty(next);
      onDirtyChange(next);
    },
    [onDirtyChange],
  );

  /** Closes the open editor, asking first when it has unsaved changes; false when the user kept it. */
  const closeEditor = async (): Promise<boolean> => {
    if (!(await confirmDiscard(confirm, dirty))) return false;
    setEditing(null);
    return true;
  };

  const openEditor = async (draft: TrackDraft) => {
    if (await confirmDiscard(confirm, dirty)) setEditing({ draft, version: 0 });
  };

  const toggleEditor = async (id: string) => {
    if (editing?.draft.id === id) {
      await closeEditor();
      return;
    }
    const spec = editorSpec(library, id);
    if (spec) await openEditor(draftFromSpec(spec, library));
  };

  const startNew = () => openEditor(newDraft(newKind, library));

  const save = (spec: TrackSpec) =>
    saveForEditor(confirm, spec, !editing?.draft.isNew, (saved) =>
      setEditing((current) => editorAfterSave(saved, spec.id, current)),
    );

  const clone = (id: string) => openEditor(cloneDraft(library, id));

  const remove = async (row: TrackRow) => {
    if (!(await deleteWithWarning(confirm, alert, row.id, row.name))) return;
    if (editing?.draft.id === row.id) setEditing(null);
  };

  return {
    rows,
    library,
    sample,
    entityLabels,
    editing,
    ...editorPlacement(editing, rows),
    newKind,
    setNewKind,
    handleDirtyChange,
    setEnabled: (id: string, enabled: boolean) => setEnabledOrAlert(alert, id, enabled),
    toggleEditor,
    closeEditor,
    startNew,
    save,
    clone,
    remove,
  };
}
