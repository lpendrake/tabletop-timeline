import {
  getSystemTrack,
  slugKey,
  takenTrackIds,
  withOptionAdditions,
  type ActionKind,
  type ActionSpec,
  type OptionSpec,
  type RungSpec,
  type TrackKind,
  type TrackLibrary,
  type TrackSpec,
} from '../../../../shared/relationships';
import { generateShortId } from '../../../../shared/ids';
import { moveItem } from './list-order';
import { t } from '../../../../shared/i18n';

/**
 * A track being edited. Numbers are strings so half-typed input is valid draft state;
 * keys are assigned once and never change.
 */
interface BaseDraft {
  id: string;
  name: string;
  actions: ActionSpec[];
  /**
   * Keys the saved spec has: actions, and the items of its list (bands, rungs or options).
   * Saved action kinds cannot change, and no new key may reuse one, even after its item is removed.
   */
  savedKeys: { actions: string[]; items: string[] };
  /** Whether the track is a built-in (only Relationship tags' added options may be edited). */
  builtIn: boolean;
  /** Whether the track has never been saved. */
  isNew: boolean;
}

export interface BandDraft {
  key: string;
  label: string;
  start: string;
}

export interface NumericDraft extends BaseDraft {
  kind: 'numeric';
  /** Empty means unbounded. */
  min: string;
  /** Empty means unbounded. */
  max: string;
  initial: string;
  step: string;
  showValue: boolean;
  bands: BandDraft[];
}

export interface OrdinalDraft extends BaseDraft {
  kind: 'ordinal';
  rungs: RungSpec[];
  /** Rung key. */
  initial: string;
}

export interface CategoricalDraft extends BaseDraft {
  kind: 'categorical';
  options: OptionSpec[];
  /** Seeded options of a built-in track: they cannot be renamed, removed or made mutual. */
  lockedOptionKeys: string[];
}

export type TrackDraft = NumericDraft | OrdinalDraft | CategoricalDraft;

// A new track's defaults are saved into the workspace's track library and its templates into
// notes and events, so they stay the same in every UI language.
const DEFAULT_TEMPLATES: Record<ActionKind, string> = {
  adjust: '{holder} changes by {amount} with {observer} — {reason}',
  set: '{holder} is set to {value} with {observer} — {reason}',
  add: '{holder} gains {option} with {observer} — {reason}',
  remove: '{holder} loses {option} with {observer} — {reason}',
};

// eslint-disable-next-line no-restricted-syntax -- written to disk
const NEW_BAND_LABEL = 'New band';
// eslint-disable-next-line no-restricted-syntax -- written to disk
const NEW_RUNG_LABEL = 'New rung';
// eslint-disable-next-line no-restricted-syntax -- written to disk
const NEW_OPTION_LABEL = 'New option';
// eslint-disable-next-line no-restricted-syntax -- written to disk
const NEW_ACTION_LABEL = 'New action';

/** The action kinds a track of this kind can have. */
export function actionKindsFor(trackKind: TrackKind): ActionKind[] {
  return trackKind === 'categorical' ? ['add', 'remove'] : ['adjust', 'set'];
}

/** The action kinds a track of this kind can have, as selector options. */
export function actionKindOptions(trackKind: TrackKind): { value: ActionKind; label: string }[] {
  return actionKindsFor(trackKind).map((value) => {
    const label = t(`settings:actionKinds.${value}`);
    return { value, label };
  });
}

/** Whether an action's kind can no longer change because it was saved. */
export function isActionKindLocked(draft: TrackDraft, actionKey: string): boolean {
  return draft.savedKeys.actions.includes(actionKey);
}

/** Keys of `items` plus the saved ones, all of which are taken for new keys. */
function takenKeys(items: readonly { key: string }[], saved: readonly string[]): Set<string> {
  return new Set([...items.map((item) => item.key), ...saved]);
}

/** A new track's actions; like the other defaults, saved as written in every UI language. */
function defaultActions(kind: TrackKind): ActionSpec[] {
  const labels: Record<ActionKind, [string, string]> = {
    adjust: ['change', 'Change'],
    set: ['set', 'Set'],
    add: ['gains', 'Gains'],
    remove: ['loses', 'Loses'],
  };
  return actionKindsFor(kind).map((actionKind) => ({
    key: labels[actionKind][0],
    label: labels[actionKind][1],
    kind: actionKind,
    template: DEFAULT_TEMPLATES[actionKind],
  }));
}

/** A fresh, valid draft with an unused id and default actions. */
export function newDraft(kind: TrackKind, library: TrackLibrary): TrackDraft {
  const base: BaseDraft = {
    id: generateShortId(takenTrackIds(library)),
    // eslint-disable-next-line no-restricted-syntax -- written to disk
    name: 'New track',
    actions: defaultActions(kind),
    savedKeys: { actions: [], items: [] },
    builtIn: false,
    isNew: true,
  };
  if (kind === 'numeric') {
    return {
      ...base,
      kind,
      min: '',
      max: '',
      initial: '0',
      step: '1',
      showValue: true,
      bands: [],
    };
  }
  if (kind === 'ordinal') {
    const rungs = [
      // eslint-disable-next-line no-restricted-syntax -- written to disk
      { key: 'rung-1', label: 'Rung 1' },
      // eslint-disable-next-line no-restricted-syntax -- written to disk
      { key: 'rung-2', label: 'Rung 2' },
    ];
    return { ...base, kind, rungs, initial: rungs[0].key };
  }
  return {
    ...base,
    kind,
    // eslint-disable-next-line no-restricted-syntax -- written to disk
    options: [{ key: 'option', label: 'Option', mutual: false }],
    lockedOptionKeys: [],
  };
}

/** A draft of an existing track, with options added to it since it was defined folded in so a save keeps them. */
export function draftFromSpec(spec: TrackSpec, library: TrackLibrary): TrackDraft {
  const full = withOptionAdditions(spec, library.optionAdditions[spec.id]);
  const system = getSystemTrack(full.id);
  const isNew = !system && !library.custom.some((track) => track.id === full.id);
  const base: BaseDraft = {
    id: full.id,
    name: full.name,
    actions: full.actions.map((a) => ({ ...a })),
    savedKeys: { actions: [], items: [] },
    builtIn: system !== undefined,
    isNew,
  };
  const saved = (items: readonly { key: string }[]) =>
    isNew
      ? base.savedKeys
      : { actions: full.actions.map((a) => a.key), items: items.map((i) => i.key) };
  if (full.kind === 'numeric') {
    return {
      ...base,
      savedKeys: saved(full.bands ?? []),
      kind: 'numeric',
      min: full.min === null ? '' : String(full.min),
      max: full.max === null ? '' : String(full.max),
      initial: String(full.initial),
      step: String(full.step),
      showValue: full.showValue,
      bands: (full.bands ?? []).map((b) => ({
        key: b.key,
        label: b.label,
        start: String(b.start),
      })),
    };
  }
  if (full.kind === 'ordinal') {
    return {
      ...base,
      savedKeys: saved(full.rungs),
      kind: 'ordinal',
      rungs: full.rungs.map((r) => ({ ...r })),
      initial: full.initial,
    };
  }
  return {
    ...base,
    savedKeys: saved(full.options),
    kind: 'categorical',
    options: full.options.map((o) => ({ ...o })),
    lockedOptionKeys: system?.kind === 'categorical' ? system.options.map((o) => o.key) : [],
  };
}

// --- Edits: each returns a new draft; an edit that does not apply returns the draft unchanged. ---

/** A built-in's name and actions are fixed. */
export function setTrackName(draft: TrackDraft, name: string): TrackDraft {
  return draft.builtIn ? draft : { ...draft, name };
}

export function setMin(draft: TrackDraft, min: string): TrackDraft {
  return draft.kind === 'numeric' ? { ...draft, min } : draft;
}

export function setMax(draft: TrackDraft, max: string): TrackDraft {
  return draft.kind === 'numeric' ? { ...draft, max } : draft;
}

export function setStep(draft: TrackDraft, step: string): TrackDraft {
  return draft.kind === 'numeric' ? { ...draft, step } : draft;
}

export function setShowValue(draft: TrackDraft, showValue: boolean): TrackDraft {
  return draft.kind === 'numeric' ? { ...draft, showValue } : draft;
}

/** Sets the starting value: the typed number for a numeric track, a rung key for an ordinal one. */
export function setInitial(draft: TrackDraft, initial: string): TrackDraft {
  return draft.kind === 'categorical' ? draft : { ...draft, initial };
}

// Bands

export function addBand(draft: TrackDraft, label: string, start: string): TrackDraft {
  if (draft.kind !== 'numeric') return draft;
  const key = slugKey(label, takenKeys(draft.bands, draft.savedKeys.items), 'band');
  return { ...draft, bands: [...draft.bands, { key, label, start }] };
}

/** Adds a band with a placeholder name and no start yet. */
export function addDefaultBand(draft: TrackDraft): TrackDraft {
  return addBand(draft, NEW_BAND_LABEL, '');
}

export function removeBand(draft: TrackDraft, key: string): TrackDraft {
  if (draft.kind !== 'numeric') return draft;
  return { ...draft, bands: draft.bands.filter((b) => b.key !== key) };
}

export function renameBand(draft: TrackDraft, key: string, label: string): TrackDraft {
  if (draft.kind !== 'numeric') return draft;
  return { ...draft, bands: draft.bands.map((b) => (b.key === key ? { ...b, label } : b)) };
}

export function setBandStart(draft: TrackDraft, key: string, start: string): TrackDraft {
  if (draft.kind !== 'numeric') return draft;
  return { ...draft, bands: draft.bands.map((b) => (b.key === key ? { ...b, start } : b)) };
}

// Rungs

export function addRung(draft: TrackDraft, label: string): TrackDraft {
  if (draft.kind !== 'ordinal') return draft;
  const key = slugKey(label, takenKeys(draft.rungs, draft.savedKeys.items), 'rung');
  const rungs = [...draft.rungs, { key, label }];
  return { ...draft, rungs, initial: draft.initial === '' ? key : draft.initial };
}

export function addDefaultRung(draft: TrackDraft): TrackDraft {
  return addRung(draft, NEW_RUNG_LABEL);
}

/** Removing the starting rung makes the first remaining rung the start. */
export function removeRung(draft: TrackDraft, key: string): TrackDraft {
  if (draft.kind !== 'ordinal') return draft;
  const rungs = draft.rungs.filter((r) => r.key !== key);
  const initial = draft.initial === key ? (rungs[0]?.key ?? '') : draft.initial;
  return { ...draft, rungs, initial };
}

export function renameRung(draft: TrackDraft, key: string, label: string): TrackDraft {
  if (draft.kind !== 'ordinal') return draft;
  return { ...draft, rungs: draft.rungs.map((r) => (r.key === key ? { ...r, label } : r)) };
}

export function moveRung(draft: TrackDraft, from: number, to: number): TrackDraft {
  if (draft.kind !== 'ordinal') return draft;
  return { ...draft, rungs: moveItem(draft.rungs, from, to) };
}

// Options

/** Whether the option is one of a built-in track's seeded options. */
export function isOptionLocked(draft: CategoricalDraft, key: string): boolean {
  return draft.lockedOptionKeys.includes(key);
}

export function addOption(draft: TrackDraft, label: string, mutual = false): TrackDraft {
  if (draft.kind !== 'categorical') return draft;
  const key = slugKey(label, takenKeys(draft.options, draft.savedKeys.items), 'option');
  return { ...draft, options: [...draft.options, { key, label, mutual }] };
}

export function addDefaultOption(draft: TrackDraft): TrackDraft {
  return addOption(draft, NEW_OPTION_LABEL);
}

export function removeOption(draft: TrackDraft, key: string): TrackDraft {
  if (draft.kind !== 'categorical' || isOptionLocked(draft, key)) return draft;
  return { ...draft, options: draft.options.filter((o) => o.key !== key) };
}

export function renameOption(draft: TrackDraft, key: string, label: string): TrackDraft {
  if (draft.kind !== 'categorical' || isOptionLocked(draft, key)) return draft;
  return { ...draft, options: draft.options.map((o) => (o.key === key ? { ...o, label } : o)) };
}

export function toggleOptionMutual(draft: TrackDraft, key: string): TrackDraft {
  if (draft.kind !== 'categorical' || isOptionLocked(draft, key)) return draft;
  return {
    ...draft,
    options: draft.options.map((o) => (o.key === key ? { ...o, mutual: !o.mutual } : o)),
  };
}

// Actions

function editActions(draft: TrackDraft, edit: (actions: ActionSpec[]) => ActionSpec[]): TrackDraft {
  return draft.builtIn ? draft : { ...draft, actions: edit(draft.actions) };
}

function actionKeysOf(draft: TrackDraft): Set<string> {
  return takenKeys(draft.actions, draft.savedKeys.actions);
}

/** Adds an action of `kind` (one the track's kind offers) with that kind's default template. */
export function addAction(draft: TrackDraft, label: string, kind: ActionKind): TrackDraft {
  if (!actionKindsFor(draft.kind).includes(kind)) return draft;
  return editActions(draft, (actions) => [
    ...actions,
    {
      key: slugKey(label, actionKeysOf(draft), 'action'),
      label,
      kind,
      template: DEFAULT_TEMPLATES[kind],
    },
  ]);
}

/** Adds an action of the track's first kind. */
export function addDefaultAction(draft: TrackDraft): TrackDraft {
  return addAction(draft, NEW_ACTION_LABEL, actionKindsFor(draft.kind)[0]);
}

export function removeAction(draft: TrackDraft, key: string): TrackDraft {
  return editActions(draft, (actions) => actions.filter((a) => a.key !== key));
}

export function relabelAction(draft: TrackDraft, key: string, label: string): TrackDraft {
  return editActions(draft, (actions) => actions.map((a) => (a.key === key ? { ...a, label } : a)));
}

export function setActionTemplate(draft: TrackDraft, key: string, template: string): TrackDraft {
  return editActions(draft, (actions) =>
    actions.map((a) => (a.key === key ? { ...a, template } : a)),
  );
}

/** Changes an unsaved action's kind to another the track's kind offers. */
export function setActionKind(draft: TrackDraft, key: string, kind: ActionKind): TrackDraft {
  if (isActionKindLocked(draft, key) || !actionKindsFor(draft.kind).includes(kind)) return draft;
  return editActions(draft, (actions) => actions.map((a) => (a.key === key ? { ...a, kind } : a)));
}

export function moveAction(draft: TrackDraft, from: number, to: number): TrackDraft {
  return editActions(draft, (actions) => moveItem(actions, from, to));
}
