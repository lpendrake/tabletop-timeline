import {
  cloneTrack,
  type LibraryEditResult,
  takenTrackIds,
  type SpecError,
  type TrackLibrary,
  type TrackSpec,
} from '../../../shared/relationships';
import { generateShortId } from '../../../shared/ids';
import { relationshipsData } from '../../relationships/data';
import type { AlertOptions, ConfirmOptions } from '../../shared/confirm-dialog/confirm-provider';
import { draftFromSpec, type TrackDraft } from './domain/track-draft';
import {
  DELETE_FAILED,
  DISCARD_CHANGES,
  deleteConfirmation,
  saveWarningMessage,
  toggleFailed,
} from './domain/track-settings';

export type Confirm = (options: ConfirmOptions) => Promise<boolean>;
export type Alert = (options: AlertOptions) => Promise<void>;

export type SaveOutcome =
  | { status: 'saved'; library: TrackLibrary }
  | { status: 'declined' }
  | { status: 'failed'; errors: SpecError[] };

function outcomeOf(result: LibraryEditResult): SaveOutcome {
  return result.ok
    ? { status: 'saved', library: result.library }
    : { status: 'failed', errors: result.errors };
}

/** Whether it is fine to drop unsaved changes: nothing to lose, or the user agrees. */
export async function confirmDiscard(confirm: Confirm, dirty: boolean): Promise<boolean> {
  return !dirty || confirm(DISCARD_CHANGES);
}

/** Saves a track, first warning with the campaign count when an existing track is used by any. */
export async function saveTrackWithWarning(
  confirm: Confirm,
  spec: TrackSpec,
  existing: boolean,
): Promise<SaveOutcome> {
  if (existing) {
    const count = await relationshipsData.countCampaignsUsingTrack(spec.id);
    if (count > 0 && !(await confirm({ message: saveWarningMessage(count) }))) {
      return { status: 'declined' };
    }
  }
  return outcomeOf(await relationshipsData.saveTrack(spec));
}

/**
 * Saves for the track editor, calling `onSaved` with the stored library on success. Resolves to
 * what the editor expects: null once saved, else the errors that stopped it — none when the user
 * declined the warning, so the draft stays unsaved without showing an error.
 */
export async function saveForEditor(
  confirm: Confirm,
  spec: TrackSpec,
  existing: boolean,
  onSaved: (library: TrackLibrary) => void,
): Promise<SpecError[] | null> {
  const outcome = await saveTrackWithWarning(confirm, spec, existing);
  if (outcome.status === 'declined') return [];
  if (outcome.status === 'failed') return outcome.errors;
  onSaved(outcome.library);
  return null;
}

/** An unsaved copy of a track under a fresh id, for the editor; saving it creates the track. */
export function cloneDraft(library: TrackLibrary, id: string): TrackDraft {
  return draftFromSpec(cloneTrack(library, id, generateShortId(takenTrackIds(library))), library);
}

/** Deletes a track after confirming with the campaign count; alerts when it fails. True once deleted. */
export async function deleteWithWarning(
  confirm: Confirm,
  alert: Alert,
  id: string,
  name: string,
): Promise<boolean> {
  const count = await relationshipsData.countCampaignsUsingTrack(id);
  if (!(await confirm(deleteConfirmation(name, count)))) return false;
  const result = await relationshipsData.deleteTrack(id);
  if (!result.ok) await alert(DELETE_FAILED);
  return result.ok;
}

/** Turns a track on or off in the open campaign; alerts when that fails. */
export async function setEnabledOrAlert(alert: Alert, id: string, enabled: boolean): Promise<void> {
  try {
    await relationshipsData.setTrackEnabled(id, enabled);
  } catch {
    await alert(toggleFailed(enabled));
  }
}
