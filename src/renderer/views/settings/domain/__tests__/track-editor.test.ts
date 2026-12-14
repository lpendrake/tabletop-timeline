import { describe, expect, it, vi } from 'vitest';
import {
  attitudeSpec,
  cloneTrack,
  compileTrack,
  EMPTY_TRACK_LIBRARY,
  pf2eReputationSpec,
  relationshipTagsSpec,
  RELATIONSHIP_TAGS_ID,
  resolveTrack,
  saveTrackInLibrary,
  type CategoricalTrackSpec,
  type OrdinalTrackSpec,
  type NumericTrackSpec,
  type TrackLibrary,
  type TrackSpec,
} from '../../../../../shared/relationships';
import { trackRows } from '../track-list';
import {
  actionKindOptions,
  actionKindsFor,
  addAction,
  addBand,
  addDefaultAction,
  addDefaultBand,
  addDefaultOption,
  addDefaultRung,
  isOptionLocked,
  addOption,
  addRung,
  draftFromSpec,
  isActionKindLocked,
  moveAction,
  moveRung,
  newDraft,
  relabelAction,
  removeAction,
  removeBand,
  removeOption,
  removeRung,
  renameBand,
  renameOption,
  renameRung,
  setActionKind,
  setActionTemplate,
  setBandStart,
  setShowValue,
  setStep,
  setInitial,
  setMax,
  setMin,
  toggleOptionMutual,
  type TrackDraft,
} from '../track-draft';
import { draftToSpec, fieldErrorsFrom, validateDraft } from '../track-draft-validation';
import {
  PLACEHOLDER_SAMPLE,
  previewDirectives,
  previewLibrary,
  previewTrackSpec,
  resolvePreviewSample,
  templateHelp,
} from '../track-preview';

const customNumeric: NumericTrackSpec = {
  ...pf2eReputationSpec,
  id: 'cu01',
  name: 'Custom rep',
};

function libraryWith(...custom: TrackSpec[]): TrackLibrary {
  return { ...EMPTY_TRACK_LIBRARY, custom };
}

function draftOf(spec: TrackSpec, library = libraryWith(spec)): TrackDraft {
  return draftFromSpec(spec, library);
}

const customOrdinal: OrdinalTrackSpec = { ...attitudeSpec, id: 'cu02', name: 'Custom attitude' };
const customTags: CategoricalTrackSpec = { ...relationshipTagsSpec, id: 'cu03', name: 'Ties' };

/** A custom copy of a built-in, as the editor opens it after "clone". */
function cloneDraft(id: string): TrackDraft {
  const spec = cloneTrack(EMPTY_TRACK_LIBRARY, id, 'zz99');
  return draftFromSpec(spec, EMPTY_TRACK_LIBRARY);
}

function errorsOf(draft: TrackDraft): Map<string, string> {
  return validateDraft(draft);
}

describe('track list', () => {
  it('built-ins are listed first and marked built-in, not deletable', () => {
    const rows = trackRows(libraryWith(customNumeric), []);
    expect(rows.map((r) => r.id)).toEqual(['rp01', 'at01', 'tg01', 'cu01']);
    const [rep, attitude, tags, custom] = rows;
    for (const row of [rep, attitude, tags]) {
      expect(row).toMatchObject({ builtIn: true, deletable: false });
    }
    expect(rep.editable).toBe(false);
    expect(attitude.editable).toBe(false);
    expect(tags.editable).toBe(true);
    expect(custom).toMatchObject({ builtIn: false, editable: true, deletable: true });
  });

  it('a custom track that does not compile is still listed', () => {
    const broken: TrackSpec = { ...customNumeric, id: 'cu09', name: 'Broken', actions: [] };
    const rows = trackRows(libraryWith(broken), []);
    expect(rows.map((r) => r.id)).toEqual(['rp01', 'at01', 'tg01', 'cu09']);
    expect(rows[3]).toMatchObject({ editable: true, deletable: true, enabled: true });
  });

  it("tracks are enabled unless in this campaign's disabled list", () => {
    const rows = trackRows(libraryWith(customNumeric), ['at01', 'cu01']);
    expect(rows.map((r) => [r.id, r.enabled])).toEqual([
      ['rp01', true],
      ['at01', false],
      ['tg01', true],
      ['cu01', false],
    ]);
  });
});

describe('track draft', () => {
  it('min and max can each be left unbounded', () => {
    const draft = newDraft('numeric', EMPTY_TRACK_LIBRARY);
    const bounds = (d: TrackDraft) => {
      const result = draftToSpec(d);
      if (!result.ok || result.spec.kind !== 'numeric') throw new Error('expected a numeric spec');
      return [result.spec.min, result.spec.max];
    };
    expect(bounds(draft)).toEqual([null, null]);
    expect(bounds(setMin(draft, '-10'))).toEqual([-10, null]);
    expect(bounds(setMax(draft, '10'))).toEqual([null, 10]);
    const broken = draftToSpec(setMax(draft, 'ten'));
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.errors.get('max')).toBe('Enter a number.');
  });

  it('band starts out of order or outside bounds show a message on the offending band', () => {
    const draft = cloneDraft('rp01');
    const reordered = setBandStart(draft, 'ignored', '-20');
    expect(errorsOf(reordered).get('band:ignored:start')).toBe(
      'Band starts must go up: Disliked (-14) comes before Ignored (-20).',
    );
    expect(errorsOf(setBandStart(draft, 'liked', '99')).get('band:liked:start')).toBe(
      "A band can't start above the maximum (50).",
    );
    expect(errorsOf(setBandStart(draft, 'hunted', '-60')).get('band:hunted:start')).toContain(
      "A band can't start below the minimum (-50).",
    );
    expect(errorsOf(setBandStart(draft, 'hunted', '-40')).get('band:hunted:start')).toBe(
      'The first band must start at the minimum.',
    );
    expect(errorsOf(setBandStart(draft, 'liked', '5.')).get('band:liked:start')).toBe(
      'Enter a number.',
    );
    expect(errorsOf(draft).size).toBe(0);
  });

  it('an initial value or rung out of range is reported on the initial field', () => {
    const numeric = cloneDraft('rp01');
    expect(errorsOf(setInitial(numeric, '51')).get('initial')).toBe(
      'Initial value must be between -50 and 50.',
    );
    expect(errorsOf(setInitial(setMax(setMin(numeric, ''), ''), '51')).size).toBe(0);
    expect(errorsOf(setInitial(setMax(numeric, ''), '-51')).get('initial')).toBe(
      'Initial value must be at least -50.',
    );
    const ordinal = cloneDraft('at01');
    expect(errorsOf(setInitial(ordinal, 'nope')).get('initial')).toBeDefined();
  });

  it('an ordinal with no rungs cannot be saved', () => {
    let draft = newDraft('ordinal', EMPTY_TRACK_LIBRARY);
    if (draft.kind !== 'ordinal') throw new Error('expected ordinal');
    for (const rung of draft.rungs) draft = removeRung(draft, rung.key);
    expect(errorsOf(draft).get('rungs')).toBe('Add at least one rung.');
    expect(draftToSpec(draft).ok).toBe(false);
  });

  it('duplicate rung, option, band or action labels are reported on the duplicate', () => {
    let ordinal = cloneDraft('at01');
    ordinal = addRung(ordinal, ' friendly ');
    const message = errorsOf(ordinal).get('rung:friendly-2');
    expect(message).toBe('Another rung is already called “friendly”.');

    let tags = draftOf(relationshipTagsSpec, EMPTY_TRACK_LIBRARY);
    tags = addOption(tags, 'Married');
    expect(errorsOf(tags).get('option:married-2')).toBe(
      'Another option is already called “Married”.',
    );

    let numeric = cloneDraft('rp01');
    numeric = addBand(numeric, 'liked', '10');
    expect(errorsOf(numeric).get('band:liked-2:label')).toBe(
      'Another band is already called “liked”.',
    );

    const custom = draftOf(customNumeric);
    const dupAction = relabelAction(custom, 'set', 'change');
    expect(errorsOf(dupAction).get('action:set:label')).toBe(
      'Another action is already called “change”.',
    );
    expect(errorsOf(relabelAction(custom, 'set', ' ')).get('action:set:label')).toBe(
      'Give this a name.',
    );
  });

  it('a template missing a role, repeating one or naming an unknown one is reported on that action', () => {
    const draft = draftOf(customNumeric);
    const template = (t: string) =>
      errorsOf(setActionTemplate(draft, 'change', t)).get('action:change:template');
    expect(template('{holder} changes {amount} — {reason}')).toBe(
      'Template needs {observer} exactly once.',
    );
    expect(template('{holder} {observer} {observer} {amount} — {reason}')).toBe(
      'Template needs {observer} exactly once.',
    );
    expect(template('{holder} {observer} {amount} {nope} — {reason}')).toBe(
      "Template can't use {nope}: it isn't a known blank.",
    );
    expect(template('{holder} {observer} {amount}')).toBe('Every template needs {reason}.');
    expect(template('{holder} {observer} {amount} {value} — {reason}')).toBe(
      "Template can't use {value} for this kind of action.",
    );
  });

  it('numeric and ordinal tracks offer adjust and set; categorical tracks offer add and remove', () => {
    expect(actionKindsFor('numeric')).toEqual(['adjust', 'set']);
    expect(actionKindsFor('ordinal')).toEqual(['adjust', 'set']);
    expect(actionKindsFor('categorical')).toEqual(['add', 'remove']);
    const numeric = newDraft('numeric', EMPTY_TRACK_LIBRARY);
    expect(addAction(numeric, 'Gains', 'add')).toBe(numeric);
  });

  it('renaming or moving a rung keeps its key; a new rung gets a fresh key', () => {
    let draft = cloneDraft('at01');
    if (draft.kind !== 'ordinal') throw new Error('expected ordinal');
    const keys = draft.rungs.map((r) => r.key);
    draft = renameRung(draft, keys[0], 'Renamed');
    draft = moveRung(draft, 0, 2);
    if (draft.kind !== 'ordinal') throw new Error('expected ordinal');
    expect(draft.rungs.find((r) => r.label === 'Renamed')?.key).toBe(keys[0]);
    expect([...draft.rungs.map((r) => r.key)].sort()).toEqual([...keys].sort());
    draft = addRung(draft, 'Renamed');
    if (draft.kind !== 'ordinal') throw new Error('expected ordinal');
    const fresh = draft.rungs[draft.rungs.length - 1].key;
    expect(keys).not.toContain(fresh);
    expect(fresh).toBe('renamed');
  });

  it("a saved action's kind is locked; an unsaved one's is not", () => {
    const saved = draftOf(customNumeric);
    expect(isActionKindLocked(saved, 'change')).toBe(true);
    expect(setActionKind(saved, 'change', 'set')).toBe(saved);
    const added = addAction(saved, 'Nudge', 'adjust');
    expect(isActionKindLocked(added, 'nudge')).toBe(false);
    const switched = setActionKind(added, 'nudge', 'set');
    expect(switched.actions.find((a) => a.key === 'nudge')?.kind).toBe('set');
    expect(setActionKind(added, 'nudge', 'add')).toBe(added);
  });

  it("Relationship tags' seeded options are locked; added ones can be renamed, made mutual or removed", () => {
    let draft = draftOf(relationshipTagsSpec, EMPTY_TRACK_LIBRARY);
    if (draft.kind !== 'categorical') throw new Error('expected categorical');
    expect(draft.lockedOptionKeys).toContain('married');
    expect(renameOption(draft, 'married', 'Wed')).toBe(draft);
    expect(removeOption(draft, 'married')).toBe(draft);
    expect(toggleOptionMutual(draft, 'hates')).toBe(draft);

    draft = addOption(draft, 'Rival');
    draft = renameOption(draft, 'rival', 'Nemesis');
    draft = toggleOptionMutual(draft, 'rival');
    const saved = draftToSpec(draft);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const result = saveTrackInLibrary(EMPTY_TRACK_LIBRARY, saved.spec);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.library.optionAdditions[RELATIONSHIP_TAGS_ID]).toEqual([
      { key: 'rival', label: 'Nemesis', mutual: true },
    ]);

    const removed = removeOption(draft, 'rival');
    if (removed.kind !== 'categorical') throw new Error('expected categorical');
    expect(removed.options.some((o) => o.key === 'rival')).toBe(false);
  });

  it("a custom track's draft keeps its added options when saved", () => {
    const custom = customTags;
    const library: TrackLibrary = {
      ...EMPTY_TRACK_LIBRARY,
      custom: [custom],
      optionAdditions: { cu03: [{ key: 'rival', label: 'rival', mutual: false }] },
    };
    const draft = draftFromSpec(custom, library);
    if (draft.kind !== 'categorical') throw new Error('expected categorical');
    expect(draft.options.map((o) => o.key)).toContain('rival');
    expect(draft.lockedOptionKeys).toEqual([]);
    const result = draftToSpec(draft);
    expect(result.ok).toBe(true);
    if (result.ok && result.spec.kind === 'categorical') {
      expect(result.spec.options.map((o) => o.key)).toContain('rival');
    }
  });

  it('a new draft for each kind is valid and saves', () => {
    for (const kind of ['numeric', 'ordinal', 'categorical'] as const) {
      const draft = newDraft(kind, EMPTY_TRACK_LIBRARY);
      expect(draft.isNew).toBe(true);
      expect(draft.id).toMatch(/^[a-z0-9]{4}$/);
      const result = draftToSpec(draft);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(saveTrackInLibrary(EMPTY_TRACK_LIBRARY, result.spec).ok).toBe(true);
    }
  });

  it('keys never change on any edit', () => {
    let draft = cloneDraft('rp01');
    const keys = (d: TrackDraft) => ({
      actions: d.actions.map((a) => a.key),
      bands: d.kind === 'numeric' ? d.bands.map((b) => b.key) : [],
    });
    const before = keys(draft);
    draft = renameBand(draft, 'liked', 'Adored');
    draft = relabelAction(draft, 'change', 'Shift');
    draft = moveAction(draft, 0, 1);
    draft = setBandStart(draft, 'liked', '30');
    expect(keys(draft).bands).toEqual(before.bands);
    expect([...keys(draft).actions].sort()).toEqual([...before.actions].sort());
    expect(draft.actions.find((a) => a.key === 'change')?.label).toBe('Shift');
  });

  it('removing a saved action and adding one with the same label gives a fresh key', () => {
    let draft = draftOf(customNumeric);
    draft = removeAction(draft, 'set');
    draft = addAction(draft, 'Set', 'set');
    expect(draft.actions.map((a) => a.key)).toEqual(['change', 'set-2']);
    expect(isActionKindLocked(draft, 'set-2')).toBe(false);
  });

  it('removing a saved rung, band or option and re-adding it gives a fresh key', () => {
    let rungs = draftOf(customOrdinal);
    if (rungs.kind !== 'ordinal') throw new Error('expected ordinal');
    const first = rungs.rungs[1];
    rungs = removeRung(rungs, first.key);
    rungs = addRung(rungs, first.label);
    if (rungs.kind !== 'ordinal') throw new Error('expected ordinal');
    expect(rungs.rungs[rungs.rungs.length - 1].key).toBe(`${first.key}-2`);

    let bands = draftOf(customNumeric);
    bands = removeBand(bands, 'liked');
    bands = addBand(bands, 'Liked', '10');
    if (bands.kind !== 'numeric') throw new Error('expected numeric');
    expect(bands.bands[bands.bands.length - 1].key).toBe('liked-2');

    let tags = draftOf(customTags);
    tags = removeOption(tags, 'married');
    tags = addOption(tags, 'Married');
    if (tags.kind !== 'categorical') throw new Error('expected categorical');
    expect(tags.options[tags.options.length - 1].key).toBe('married-2');
  });

  it('a clone of each built-in is a new, unlocked, custom draft', () => {
    for (const id of ['rp01', 'at01', 'tg01']) {
      const draft = cloneDraft(id);
      expect(draft).toMatchObject({ isNew: true, builtIn: false });
      expect(draft.savedKeys).toEqual({ actions: [], items: [] });
      expect(isActionKindLocked(draft, draft.actions[0].key)).toBe(false);
      if (draft.kind === 'categorical') expect(draft.lockedOptionKeys).toEqual([]);
    }
  });

  it('drafts of the built-ins and their clones save back to their specs', () => {
    for (const spec of [pf2eReputationSpec, attitudeSpec, relationshipTagsSpec]) {
      const builtIn = draftToSpec(draftFromSpec(spec, EMPTY_TRACK_LIBRARY));
      expect(builtIn.ok).toBe(true);
      if (builtIn.ok) expect(builtIn.spec).toEqual(spec);
      const clone = cloneTrack(EMPTY_TRACK_LIBRARY, spec.id, 'zz99');
      const copy = draftToSpec(draftFromSpec(clone, EMPTY_TRACK_LIBRARY));
      expect(copy.ok).toBe(true);
      if (copy.ok) expect(copy.spec).toEqual(clone);
    }
  });

  it('show value, band removal, band renaming, action moving and relabelling edit the draft', () => {
    let draft = draftOf(customNumeric);
    if (draft.kind !== 'numeric') throw new Error('expected numeric');
    expect(setShowValue(draft, false)).toMatchObject({ showValue: false });
    const bandCount = draft.bands.length;
    draft = removeBand(draft, 'liked');
    draft = renameBand(draft, 'ignored', 'Overlooked');
    draft = moveAction(draft, 0, 1);
    draft = relabelAction(draft, 'set', 'Fix');
    if (draft.kind !== 'numeric') throw new Error('expected numeric');
    expect(draft.bands).toHaveLength(bandCount - 1);
    expect(draft.bands.find((b) => b.key === 'ignored')?.label).toBe('Overlooked');
    expect(draft.actions.map((a) => a.key)).toEqual(['set', 'change']);
    expect(draft.actions[0].label).toBe('Fix');
  });

  it('an unreadable band start does not hide min above max', () => {
    let draft = draftOf(customNumeric);
    draft = setBandStart(draft, 'liked', 'abc');
    draft = setMin(setMax(draft, '-60'), '40');
    const errors = errorsOf(draft);
    expect(errors.get('band:liked:start')).toBe('Enter a number.');
    expect(errors.get('min')).toBe("The minimum can't be above the maximum.");
    expect(errorsOf(setStep(draftOf(customNumeric), '0')).get('step')).toBe(
      'Step must be more than 0.',
    );
    expect(errorsOf(setStep(draftOf(customNumeric), 'x')).get('step')).toBe('Enter a number.');
  });

  it('an error that names no field is shown on the track and blocks saving', () => {
    const draft = draftOf(customNumeric);
    const errors = fieldErrorsFrom([{ code: 'empty-label', detail: 'nobody' }], draft);
    expect(errors.get('track')).toBeDefined();
    expect(errors.size).toBe(1);
  });

  it('errors returned by a failed save map to their fields', () => {
    const draft = draftOf(customNumeric);
    const errors = fieldErrorsFrom(
      [
        { code: 'action-kind-changed', detail: 'change' },
        { code: 'kind-changed' },
        { code: 'duplicate-action-key', detail: 'set' },
        { code: 'duplicate-action-label', detail: 'set' },
      ],
      draft,
    );
    expect(errors.get('action:change:kind')).toBe("A saved action's kind can't be changed.");
    expect(errors.get('track')).toBe("A saved track's kind can't be changed.");
    expect(errors.get('action:set:label')).toBe(
      'Duplicates another action. Another action is already called “Set”.',
    );
  });

  it('a save that fails for lack of a workspace says so on the track', () => {
    const errors = fieldErrorsFrom([{ code: 'no-workspace' }], draftOf(customNumeric));
    expect(errors.get('track')).toBe("No workspace folder is set, so the track can't be saved.");
    expect(errors.size).toBe(1);
  });
});

describe('track preview', () => {
  const sample = { holder: 'ab12', observer: 'cd34' };

  it('the preview fills every blank in template order and the empty preview leaves every blank empty', () => {
    const preview = previewDirectives(draftOf(pf2eReputationSpec), 'change', sample);
    expect(preview.filled).toBe(
      '{{rp01.change {amount:1} rep for {holder:[[ab12]]} with {observer:[[cd34]]} — {reason:example reason}}}',
    );
    expect(preview.empty).toBe(
      '{{rp01.change {amount:} rep for {holder:} with {observer:} — {reason:}}}',
    );
    expect(previewDirectives(draftOf(attitudeSpec), 'set', sample).filled).toContain(
      `{value:${attitudeSpec.rungs[0].key}}`,
    );
    expect(previewDirectives(draftOf(relationshipTagsSpec), 'gains', sample).filled).toContain(
      '{option:member}',
    );
    expect(previewDirectives(draftOf(relationshipTagsSpec), 'missing', sample)).toEqual({
      filled: '',
      empty: '',
    });
  });

  it("reordering a template's blanks reorders the preview", () => {
    const reordered: NumericTrackSpec = {
      ...customNumeric,
      actions: [
        {
          key: 'change',
          label: 'Change',
          kind: 'adjust',
          template: '{reason}: {observer} to {holder} by {amount}',
        },
      ],
    };
    expect(previewDirectives(draftOf(reordered), 'change', sample).filled).toBe(
      '{{cu01.change {reason:example reason}: {observer:[[cd34]]} to {holder:[[ab12]]} by {amount:1}}}',
    );
  });

  it('the preview still renders while another field is invalid', () => {
    let draft = draftOf(customNumeric);
    draft = setStep(setMax(setMin(draft, 'abc'), 'x'), '');
    draft = setActionTemplate(draft, 'change', '{reason} {observer} {holder} {amount} {nope}');
    expect(draftToSpec(draft).ok).toBe(false);
    expect(previewDirectives(draft, 'change', sample).filled).toBe(
      '{{cu01.change {reason:example reason} {observer:[[cd34]]} {holder:[[ab12]]} {amount:1} {nope:}}}',
    );
  });

  it('a numeric set preview uses the initial value clamped to readable bounds', () => {
    const draft = setInitial(setMax(draftOf(customNumeric), '10'), '30');
    expect(previewDirectives(draft, 'set', sample).filled).toContain('{value:10}');
    expect(previewDirectives(setMax(draft, 'x'), 'set', sample).filled).toContain('{value:30}');
  });
});

describe('block preview spec', () => {
  it('template help lists the blanks the action needs, joined as the OS locale writes a list', () => {
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    try {
      expect(templateHelp('adjust', 'numeric')).toBe(
        'Use {holder}, {observer}, {amount} and {reason}; add a prompt with {amount:Steps}',
      );
      expect(templateHelp('add', 'categorical')).toContain('{option}');
      languages.mockReturnValue(['en-US']);
      expect(templateHelp('adjust', 'numeric')).toContain('{amount}, and {reason}');
    } finally {
      languages.mockRestore();
    }
  });

  it('the block preview spec compiles while another field is invalid', () => {
    const numeric = setStep(setMin(setMax(cloneDraft('rp01'), '1'), '5'), 'x');
    expect(validateDraft(numeric).size).toBeGreaterThan(0);
    const spec = previewTrackSpec(numeric, 'change');
    expect(spec && 'track' in compileTrack(spec)).toBe(true);

    let ordinal = addRung(cloneDraft('at01'), ' ');
    ordinal = setInitial(ordinal, 'nope');
    const ordinalSpec = previewTrackSpec(ordinal, 'set');
    expect(ordinalSpec && 'track' in compileTrack(ordinalSpec)).toBe(true);

    const tags = addOption(draftOf(relationshipTagsSpec, EMPTY_TRACK_LIBRARY), '');
    const tagSpec = previewTrackSpec(tags, 'gains');
    expect(tagSpec && 'track' in compileTrack(tagSpec)).toBe(true);
  });

  it('an invalid template gives no preview spec', () => {
    const draft = setActionTemplate(cloneDraft('rp01'), 'change', 'no blanks here');
    expect(previewTrackSpec(draft, 'change')).toBeNull();
    expect(previewTrackSpec(draft, 'missing')).toBeNull();
  });

  it('the preview library replaces the draft track and keeps the rest', () => {
    const draft = draftOf(customNumeric);
    const spec = previewTrackSpec(draft, 'change');
    if (!spec) throw new Error('expected a spec');
    const library = previewLibrary(libraryWith(customNumeric, customOrdinal), spec);
    expect(library.custom.map((t) => t.id)).toEqual(['cu02', 'cu01']);
    expect(library.custom[1]).toBe(spec);
  });

  it('an ordinal with no rungs gives no preview spec', () => {
    let draft = cloneDraft('at01');
    for (const rung of draft.kind === 'ordinal' ? [...draft.rungs] : []) {
      draft = removeRung(draft, rung.key);
    }
    expect(previewTrackSpec(draft, 'set')).toBeNull();
  });

  it("the preview library carries Relationship tags' added options as additions", () => {
    const draft = addOption(draftOf(relationshipTagsSpec, EMPTY_TRACK_LIBRARY), 'Rival');
    const spec = previewTrackSpec(draft, 'gains');
    if (!spec) throw new Error('expected a spec');
    const library = previewLibrary(EMPTY_TRACK_LIBRARY, spec);
    expect(library.optionAdditions[RELATIONSHIP_TAGS_ID]?.map((o) => o.key)).toEqual(['rival']);
    const resolved = resolveTrack(RELATIONSHIP_TAGS_ID, library);
    expect(resolved?.kind === 'categorical' && resolved.options.map((o) => o.key)).toContain(
      'rival',
    );
  });
});

describe('preview sample', () => {
  it('names the placeholder holder and observer generically', () => {
    const labels = new Map([['ab01', 'Sera']]);
    const resolved = resolvePreviewSample(null, labels);
    expect(resolved.sample).toBe(PLACEHOLDER_SAMPLE);
    expect(resolved.labels.get(PLACEHOLDER_SAMPLE.holder)).toBe('Holder');
    expect(resolved.labels.get(PLACEHOLDER_SAMPLE.observer)).toBe('Observer');
    expect(resolved.labels.get('ab01')).toBe('Sera');
  });

  it('leaves a real sample and its labels untouched', () => {
    const labels = new Map([['ab01', 'Sera']]);
    const sample = { holder: 'ab01', observer: 'ab02' };
    const resolved = resolvePreviewSample(sample, labels);
    expect(resolved.sample).toBe(sample);
    expect(resolved.labels).toBe(labels);
  });
});

describe('default additions', () => {
  it('adds the first action kind, band, rung and option with default labels', () => {
    expect(addDefaultAction(cloneDraft('rp01')).actions.at(-1)).toMatchObject({
      kind: 'adjust',
      label: 'New action',
    });
    expect(addDefaultAction(draftOf(customTags)).actions.at(-1)?.kind).toBe('add');
    const numeric = addDefaultBand(cloneDraft('rp01'));
    expect(numeric.kind === 'numeric' && numeric.bands.at(-1)?.label).toBe('New band');
    const ordinal = addDefaultRung(cloneDraft('at01'));
    expect(ordinal.kind === 'ordinal' && ordinal.rungs.at(-1)?.label).toBe('New rung');
    const tags = addDefaultOption(draftOf(customTags));
    expect(tags.kind === 'categorical' && tags.options.at(-1)?.label).toBe('New option');
  });

  it('offers labelled action kinds per track kind', () => {
    expect(actionKindOptions('numeric')).toEqual([
      { value: 'adjust', label: 'Adjust' },
      { value: 'set', label: 'Set' },
    ]);
    expect(actionKindOptions('categorical').map((o) => o.value)).toEqual(['add', 'remove']);
  });

  it('knows which options are locked', () => {
    const draft = draftOf(relationshipTagsSpec, EMPTY_TRACK_LIBRARY);
    if (draft.kind !== 'categorical') throw new Error('expected categorical');
    expect(isOptionLocked(draft, relationshipTagsSpec.options[0].key)).toBe(true);
    expect(isOptionLocked(addOption(draft, 'Rival') as typeof draft, 'rival')).toBe(false);
  });
});
