import { describe, it, expect } from 'vitest';
import {
  campaignCountPhrase,
  deleteConfirmation,
  editorAfterSave,
  editorPlacement,
  pickPreviewSample,
  saveWarningMessage,
} from '../track-settings';
import type { EntityIndexEntry } from '../../../../../shared/entity-index-entry';
import {
  attitudeSpec,
  EMPTY_TRACK_LIBRARY,
  type TrackLibrary,
} from '../../../../../shared/relationships';
import { newDraft } from '../track-draft';
import { trackRows } from '../track-list';

const note = (id: string, type: EntityIndexEntry['type'] = 'note'): EntityIndexEntry => ({
  id,
  path: `${id}.md`,
  title: id,
  type,
});

describe('track settings copy', () => {
  it('campaign counts read naturally in the singular and plural', () => {
    expect(campaignCountPhrase(1)).toBe('1 campaign');
    expect(campaignCountPhrase(2)).toBe('2 campaigns');
    expect(saveWarningMessage(1)).toContain('Used by 1 campaign.');
    expect(deleteConfirmation('Favour', 2).message).toContain('In use by 2 campaigns');
    expect(deleteConfirmation('Favour', 0).message).toBe('No campaign uses this track.');
  });
});

describe('pickPreviewSample', () => {
  it('prefers the default holder as holder', () => {
    expect(pickPreviewSample([note('a'), note('b'), note('c')], 'c')).toEqual({
      holder: 'c',
      observer: 'a',
    });
  });

  it('uses the first two notes without a default holder, ignoring events', () => {
    expect(pickPreviewSample([note('e', 'event'), note('a'), note('b')], null)).toEqual({
      holder: 'a',
      observer: 'b',
    });
  });

  it('is null with fewer than two notes', () => {
    expect(pickPreviewSample([note('a'), note('e', 'event')], null)).toBeNull();
  });
});

describe('editorAfterSave', () => {
  const library: TrackLibrary = {
    ...EMPTY_TRACK_LIBRARY,
    custom: [{ ...attitudeSpec, id: 'cu01', name: 'Mood (stored)' }],
  };

  it('remounts from the track as stored, no longer new', () => {
    const current = { draft: newDraft('ordinal', EMPTY_TRACK_LIBRARY), version: 2 };
    const next = editorAfterSave(library, 'cu01', current);
    expect(next?.version).toBe(3);
    expect(next?.draft.name).toBe('Mood (stored)');
    expect(next?.draft.isNew).toBe(false);
  });

  it('closes the editor when the stored library has no such track', () => {
    expect(editorAfterSave(library, 'cu99', null)).toBeNull();
  });
});

describe('editorPlacement', () => {
  const rows = trackRows(EMPTY_TRACK_LIBRARY, []);

  it('puts the editor of a listed track under its row', () => {
    const draft = newDraft('numeric', EMPTY_TRACK_LIBRARY);
    const listed = { draft: { ...draft, id: rows[0].id }, version: 0 };
    expect(editorPlacement(listed, rows)).toEqual({
      editorRowId: rows[0].id,
      editorBelowList: false,
    });
  });

  it('puts a draft that is not a row yet below the list, and nothing when closed', () => {
    const draft = newDraft('numeric', EMPTY_TRACK_LIBRARY);
    expect(editorPlacement({ draft, version: 0 }, rows)).toEqual({
      editorRowId: null,
      editorBelowList: true,
    });
    expect(editorPlacement(null, rows)).toEqual({ editorRowId: null, editorBelowList: false });
  });
});
