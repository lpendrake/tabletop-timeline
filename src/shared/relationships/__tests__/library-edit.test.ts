import { describe, it, expect } from 'vitest';

import {
  EMPTY_TRACK_LIBRARY,
  RELATIONSHIP_TAGS_ID,
  SYSTEM_TRACKS,
  attitudeSpec,
  cloneTrack,
  deleteTrackFromLibrary,
  deltasForFile,
  interpretDirective,
  ledgerKey,
  parseDirectives,
  pf2eReputationSpec,
  relationshipTagsSpec,
  resolveTrack,
  saveTrackInLibrary,
  takenTrackIds,
  validateTrackSpec,
  validateTrackForSave,
  currentValue,
  deletedTrackNameIn,
  type CategoricalTrackSpec,
  type OrdinalTrackSpec,
  type NumericTrackSpec,
  type TrackLibrary,
  type TrackSpec,
} from '../index.js';
import { generateShortId } from '../../ids.js';

const A = 'a1b2';
const C = 'c3d4';

const custom = (id = 'cu01'): OrdinalTrackSpec => ({ ...attitudeSpec, id, name: 'Mood' });

function libraryWith(...specs: TrackSpec[]): TrackLibrary {
  return { ...EMPTY_TRACK_LIBRARY, custom: specs };
}

function saved(library: TrackLibrary, spec: TrackSpec): TrackLibrary {
  const result = saveTrackInLibrary(library, spec);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.library;
}

function codes(result: { ok: boolean; errors?: { code: string }[] }): string[] {
  return result.ok ? [] : (result.errors ?? []).map((e) => e.code);
}

function deltasOf(source: string, library: TrackLibrary, trackId: string) {
  const result = deltasForFile(
    { path: 'n.md', source, isEvent: true, epochSeconds: 1 },
    { library },
  );
  return result.ledgers.get(ledgerKey(A, C, trackId)) ?? [];
}

function deletedLibrary(): TrackLibrary {
  const result = deleteTrackFromLibrary(libraryWith(custom()), 'cu01');
  if (!result.ok) throw new Error('delete failed');
  return result.library;
}

describe('library edits', () => {
  it("renaming or reordering rungs, options and actions leaves existing directives' meaning unchanged (shifts stay N steps on the new ladder)", () => {
    const ordinal = custom();
    const tags: CategoricalTrackSpec = {
      kind: 'categorical',
      id: 'cu02',
      name: 'Bonds',
      options: [
        { key: 'ally', label: 'ally', mutual: true },
        { key: 'foe', label: 'foe', mutual: false },
      ],
      actions: relationshipTagsSpec.actions,
    };
    const before = libraryWith(ordinal, tags);

    const source = [
      '{{cu01.shift Attitude shift: {holder:[[a1b2]]} moves {amount:1} with {observer:[[c3d4]]} — {reason:x}}}',
      '{{cu01.set Attitude: {observer:[[c3d4]]} is {value:friendly} toward {holder:[[a1b2]]} — {reason:y}}}',
      '{{cu02.gains Give {holder:[[a1b2]]} relationship: {option:foe} → {observer:[[c3d4]]} — {reason:z}}}',
    ].join('\n');

    const reorderedOrdinal: OrdinalTrackSpec = {
      ...ordinal,
      rungs: [...ordinal.rungs].reverse().map((r) => ({ ...r, label: `${r.label}!` })),
      actions: [...ordinal.actions].reverse().map((a) => ({ ...a, label: `${a.label}!` })),
    };
    const reorderedTags: CategoricalTrackSpec = {
      ...tags,
      options: [...tags.options].reverse().map((o) => ({ ...o, label: `${o.label}!` })),
      actions: [...tags.actions].reverse().map((a) => ({ ...a, label: `${a.label}!` })),
    };
    const after = saved(saved(before, reorderedOrdinal), reorderedTags);

    const valueOf = (library: TrackLibrary, id: string, deltas: ReturnType<typeof deltasOf>) => {
      const track = resolveTrack(id, library);
      if (!track) throw new Error(`${id} did not resolve`);
      return currentValue({ holder: A, observer: C, track: id, deltas }, track, 10).value;
    };

    // Set directives keep their rung key (only its label changes).
    const ordinalBefore = deltasOf(source, before, 'cu01');
    const ordinalAfter = deltasOf(source, after, 'cu01');
    expect(ordinalAfter.map((d) => d.op)).toEqual(ordinalBefore.map((d) => d.op));
    expect(ordinalAfter.filter((d) => d.op === 'set')).toEqual(
      ordinalBefore.filter((d) => d.op === 'set'),
    );
    const setOnly = ordinalAfter.filter((d) => d.op === 'set');
    expect(valueOf(after, 'cu01', setOnly)).toBe('friendly');
    const ladder = resolveTrack('cu01', after);
    expect(ladder?.kind === 'ordinal' && ladder.format('friendly')).toBe('Friendly!');

    // A shift stays the same number of steps; where it lands follows the new rung order.
    const shiftBefore = ordinalBefore.find((d) => d.op === 'adjust');
    const shiftAfter = ordinalAfter.find((d) => d.op === 'adjust');
    expect(shiftAfter && 'by' in shiftAfter && shiftAfter.by).toBe(
      shiftBefore && 'by' in shiftBefore ? shiftBefore.by : undefined,
    );

    // Gains/Loses keep their option keys, and the value is the same option key set.
    const tagsBefore = deltasOf(source, before, 'cu02');
    const tagsAfter = deltasOf(source, after, 'cu02');
    expect(tagsAfter.length).toBeGreaterThan(0);
    expect(tagsAfter).toEqual(tagsBefore);
    expect(valueOf(after, 'cu02', tagsAfter)).toEqual(valueOf(before, 'cu02', tagsBefore));
    expect(valueOf(after, 'cu02', tagsAfter)).toEqual(['foe']);
  });

  it("a directive on a deleted track reads 'Relationship track X (id) was deleted'", () => {
    const library = deletedLibrary();
    const d = parseDirectives(
      '{{cu01.shift Attitude shift: {holder:[[a1b2]]} moves {amount:1} with {observer:[[c3d4]]} — {reason:x}}}',
    ).directives[0];
    const ctx = {
      resolveTrack: (id: string) => resolveTrack(id, library),
      deletedTrackName: deletedTrackNameIn(library),
    };
    const result = interpretDirective(d, ctx);
    expect(result.status).toBe('invalid');
    expect(result.status === 'invalid' && result.problems).toEqual([
      { code: 'deleted-track', message: 'Relationship track Mood (cu01) was deleted' },
    ]);

    const unknown = interpretDirective({ ...d, trackId: 'zz99' }, ctx);
    expect(unknown.status === 'invalid' && unknown.problems[0].code).toBe('unknown-track');
  });

  it('deleting a custom track keeps its id, name, kind, keys and action keys as a tombstone', () => {
    const library = deletedLibrary();
    expect(library.custom).toEqual([]);
    expect(library.deleted).toEqual([
      {
        id: 'cu01',
        name: 'Mood',
        kind: 'ordinal',
        keys: attitudeSpec.rungs.map((r) => r.key),
        actionKeys: ['shift', 'set'],
      },
    ]);

    const tags: CategoricalTrackSpec = { ...relationshipTagsSpec, id: 'cu02', name: 'Bonds' };
    const withAddition: TrackLibrary = {
      ...libraryWith(tags),
      optionAdditions: { cu02: [{ key: 'rival', label: 'rival', mutual: false }] },
    };
    const result = deleteTrackFromLibrary(withAddition, 'cu02');
    expect(result.ok && result.library.optionAdditions).toEqual({});
    expect(result.ok && result.library.deleted[0].keys).toContain('rival');

    expect(codes(deleteTrackFromLibrary(library, 'cu01'))).toEqual(['unknown-track']);
  });

  it('built-in tracks cannot be saved over or deleted', () => {
    for (const spec of [pf2eReputationSpec, attitudeSpec]) {
      expect(codes(saveTrackInLibrary(EMPTY_TRACK_LIBRARY, { ...spec, name: 'Mine' }))).toEqual([
        'built-in',
      ]);
    }
    for (const { id } of SYSTEM_TRACKS) {
      expect(codes(deleteTrackFromLibrary(EMPTY_TRACK_LIBRARY, id))).toEqual(['built-in']);
    }
  });

  it('Relationship tags accepts new options but not changes to seeded ones', () => {
    const added = { key: 'rival', label: 'rival', mutual: true };
    const withAdded: CategoricalTrackSpec = {
      ...relationshipTagsSpec,
      options: [...relationshipTagsSpec.options, added],
    };
    const library = saved(EMPTY_TRACK_LIBRARY, withAdded);
    expect(library.optionAdditions[RELATIONSHIP_TAGS_ID]).toEqual([added]);
    expect(library.custom).toEqual([]);

    const renamed: CategoricalTrackSpec = {
      ...withAdded,
      options: withAdded.options.map((o) => (o.key === 'rival' ? { ...o, label: 'nemesis' } : o)),
    };
    expect(saved(library, renamed).optionAdditions[RELATIONSHIP_TAGS_ID][0].label).toBe('nemesis');

    const removed = saveTrackInLibrary(library, relationshipTagsSpec);
    expect(removed.ok && RELATIONSHIP_TAGS_ID in removed.library.optionAdditions).toBe(false);

    const reordered: CategoricalTrackSpec = {
      ...withAdded,
      options: [withAdded.options[1], withAdded.options[0], ...withAdded.options.slice(2)],
    };
    expect(codes(saveTrackInLibrary(library, reordered))).toContain('built-in-option-changed');
    const addedFirst: CategoricalTrackSpec = {
      ...withAdded,
      options: [added, ...relationshipTagsSpec.options],
    };
    expect(codes(saveTrackInLibrary(library, addedFirst))).toContain('built-in-option-changed');

    const seededRenamed: CategoricalTrackSpec = {
      ...withAdded,
      options: withAdded.options.map((o) => (o.key === 'member' ? { ...o, label: 'x' } : o)),
    };
    expect(codes(saveTrackInLibrary(library, seededRenamed))).toEqual(['built-in-option-changed']);
    const seededRemoved: CategoricalTrackSpec = {
      ...withAdded,
      options: withAdded.options.filter((o) => o.key !== 'married'),
    };
    expect(codes(saveTrackInLibrary(library, seededRemoved))).toContain('built-in-option-changed');
  });

  it("an existing action's kind cannot change; a new action's can be any kind the track supports", () => {
    const base = libraryWith(custom());
    const changed: OrdinalTrackSpec = {
      ...custom(),
      actions: custom().actions.map((a) =>
        a.key === 'set' ? { ...a, kind: 'adjust', template: attitudeSpec.actions[0].template } : a,
      ),
    };
    const result = saveTrackInLibrary(base, changed);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toContainEqual({
      code: 'action-kind-changed',
      detail: 'set',
    });

    const extra: OrdinalTrackSpec = {
      ...custom(),
      actions: [
        ...custom().actions,
        { ...attitudeSpec.actions[0], key: 'nudge', label: 'Nudge' },
        { ...attitudeSpec.actions[1], key: 'force', label: 'Force' },
      ],
    };
    expect(saveTrackInLibrary(base, extra).ok).toBe(true);
  });

  it("a track's kind cannot change", () => {
    const base = libraryWith(custom());
    const numeric: NumericTrackSpec = { ...pf2eReputationSpec, id: 'cu01', name: 'Mood' };
    expect(codes(saveTrackInLibrary(base, numeric))).toContain('kind-changed');
  });

  it('rejects a deleted id, and saves keep order, appending new tracks', () => {
    expect(codes(saveTrackInLibrary(deletedLibrary(), custom()))).toEqual(['deleted-id']);
    const lib = saved(saved(libraryWith(custom('cu01')), custom('cu02')), {
      ...custom('cu01'),
      name: 'Renamed',
    });
    expect(lib.custom.map((t) => [t.id, t.name])).toEqual([
      ['cu01', 'Renamed'],
      ['cu02', 'Mood'],
    ]);
  });

  it('new track ids never collide with built-in, custom or deleted ids', () => {
    const withCustom = saved(deletedLibrary(), custom('cu02'));
    const taken = takenTrackIds(withCustom);
    for (const id of [...SYSTEM_TRACKS.map((t) => t.id), 'cu01', 'cu02']) {
      expect(taken.has(id)).toBe(true);
    }
    for (let i = 0; i < 200; i++) expect(taken.has(generateShortId(taken))).toBe(false);
  });

  it('a clone of PF2E Reputation is a custom track with the same bands and actions and a new id', () => {
    const clone = cloneTrack(EMPTY_TRACK_LIBRARY, pf2eReputationSpec.id, 'cu09');
    expect(clone).toEqual({ ...pf2eReputationSpec, id: 'cu09', name: 'PF2E Reputation copy' });
    expect(clone).not.toBe(pf2eReputationSpec);
    expect(saved(EMPTY_TRACK_LIBRARY, clone).custom.map((t) => t.id)).toEqual(['cu09']);
    expect(() => cloneTrack(EMPTY_TRACK_LIBRARY, 'zzzz', 'cu10')).toThrow();
  });

  it('a clone of Relationship tags includes user-added options', () => {
    const rival = { key: 'rival', label: 'rival', mutual: false };
    const library: TrackLibrary = {
      ...EMPTY_TRACK_LIBRARY,
      optionAdditions: { [RELATIONSHIP_TAGS_ID]: [rival] },
    };
    const clone = cloneTrack(library, RELATIONSHIP_TAGS_ID, 'cu09');
    expect(clone.kind === 'categorical' && clone.options).toEqual([
      ...relationshipTagsSpec.options,
      rival,
    ]);
  });
});

describe('validateTrackSpec: editor checks', () => {
  const errorCodes = (spec: TrackSpec) => {
    const r = validateTrackForSave(spec);
    return r.ok ? [] : r.errors.map((e) => `${e.code}:${e.detail ?? ''}`);
  };

  it('rejects initial out of range, non-positive step, empty name, blank labels, duplicate labels, no actions', () => {
    expect(errorCodes({ ...pf2eReputationSpec, initial: 99 })).toContain('initial-out-of-range:');
    expect(errorCodes({ ...pf2eReputationSpec, step: 0 })).toContain('step-not-positive:');
    expect(errorCodes({ ...pf2eReputationSpec, name: '  ' })).toContain('empty-name:');
    expect(errorCodes({ ...pf2eReputationSpec, actions: [] })).toContain('no-actions:');
    expect(
      errorCodes({
        ...pf2eReputationSpec,
        bands: [
          { key: 'hunted', label: 'Hunted', start: -50 },
          { key: 'x', label: ' hunted ', start: 0 },
          { key: 'y', label: ' ', start: 5 },
        ],
      }),
    ).toEqual(expect.arrayContaining(['duplicate-band-label:x', 'empty-label:y']));
    expect(
      errorCodes({
        ...attitudeSpec,
        rungs: [...attitudeSpec.rungs, { key: 'z', label: 'HOSTILE' }],
      }),
    ).toContain('duplicate-rung-label:z');
    expect(
      errorCodes({
        ...relationshipTagsSpec,
        options: [...relationshipTagsSpec.options, { key: 'z', label: 'Married', mutual: false }],
      }),
    ).toContain('duplicate-option-label:z');
    expect(
      errorCodes({
        ...attitudeSpec,
        actions: [{ ...attitudeSpec.actions[0] }, { ...attitudeSpec.actions[1], label: 'shift' }],
      }),
    ).toContain('duplicate-action-label:set');
    expect(
      errorCodes({ ...attitudeSpec, actions: [{ ...attitudeSpec.actions[0], label: '' }] }),
    ).toContain('empty-label:shift');
  });

  it('a hand-edited track with no actions or a duplicate label still resolves but cannot be saved', () => {
    const noActions: OrdinalTrackSpec = { ...custom('cu01'), actions: [] };
    const duplicateLabel: OrdinalTrackSpec = {
      ...custom('cu02'),
      rungs: [...attitudeSpec.rungs, { key: 'extra', label: attitudeSpec.rungs[0].label }],
    };
    const library = libraryWith(noActions, duplicateLabel);
    expect(resolveTrack('cu01', library)).not.toBeNull();
    expect(resolveTrack('cu02', library)).not.toBeNull();
    expect(codes(saveTrackInLibrary(library, noActions))).toContain('no-actions');
    expect(codes(saveTrackInLibrary(library, duplicateLabel))).toContain('duplicate-rung-label');
  });

  it('accepts all built-in tracks', () => {
    for (const spec of SYSTEM_TRACKS) expect(validateTrackSpec(spec)).toEqual({ ok: true });
  });
});
