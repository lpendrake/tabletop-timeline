/**
 * Pure edits of a `TrackLibrary`, used by the settings editor to save and delete tracks:
 * every save is validated, keys stay immutable, system tracks stay untouched, and a deleted
 * track leaves a tombstone. (Adding a single option is the main process's `addOption`.)
 */

import type { ActionSpec, OptionSpec, TrackId, TrackSpec } from './spec.js';
import { DeletedTrack, TrackLibrary, withOptionAdditions } from './registry.js';
import { SpecError, SpecErrorCode, validateTrackForSave } from './resolve.js';
import { getSystemTrack, RELATIONSHIP_TAGS_ID } from './system/index.js';

export type LibraryEditResult =
  | { ok: true; library: TrackLibrary }
  | { ok: false; errors: SpecError[] };

/** A kebab-case slug of `label`, made unique among `taken` with `-2`, `-3`, … */
export function slugKey(label: string, taken: ReadonlySet<string>, fallback = 'item'): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

function fail(code: SpecErrorCode, detail?: string): { ok: false; errors: SpecError[] } {
  return { ok: false, errors: [{ code, detail }] };
}

function sameAction(a: ActionSpec, b: ActionSpec): boolean {
  return a.key === b.key && a.label === b.label && a.kind === b.kind && a.template === b.template;
}

/** Checks a Relationship tags save (seeded options first, in order and unchanged; name and actions unchanged); returns the added options. */
function builtInTagsAdditions(spec: TrackSpec): { additions: OptionSpec[] } | SpecError[] {
  const system = getSystemTrack(RELATIONSHIP_TAGS_ID);
  if (system?.kind !== 'categorical' || spec.kind !== 'categorical') return [{ code: 'built-in' }];

  const errors: SpecError[] = [];
  if (spec.name !== system.name) errors.push({ code: 'built-in-name-changed' });
  const sameActions =
    spec.actions.length === system.actions.length &&
    system.actions.every((a, i) => sameAction(a, spec.actions[i]));
  if (!sameActions) errors.push({ code: 'built-in-actions-changed' });
  system.options.forEach((seeded, i) => {
    const found = spec.options[i];
    if (
      !found ||
      found.key !== seeded.key ||
      found.label !== seeded.label ||
      found.mutual !== seeded.mutual
    ) {
      errors.push({ code: 'built-in-option-changed', detail: seeded.key });
    }
  });
  if (errors.length > 0) return errors;

  const added = spec.options.slice(system.options.length);
  return { additions: added };
}

function lockErrors(existing: TrackSpec, spec: TrackSpec): SpecError[] {
  if (existing.kind !== spec.kind) return [{ code: 'kind-changed' }];
  const errors: SpecError[] = [];
  for (const action of spec.actions) {
    const before = existing.actions.find((a) => a.key === action.key);
    if (before && before.kind !== action.kind) {
      errors.push({ code: 'action-kind-changed', detail: action.key });
    }
  }
  return errors;
}

/** Saves a track: upserts a custom track by id, or records new options on Relationship tags. */
export function saveTrackInLibrary(library: TrackLibrary, spec: TrackSpec): LibraryEditResult {
  if (library.deleted.some((t) => t.id === spec.id)) return fail('deleted-id', spec.id);

  const validation = validateTrackForSave(spec);
  const errors = validation.ok ? [] : validation.errors;

  if (getSystemTrack(spec.id)) {
    if (spec.id !== RELATIONSHIP_TAGS_ID) return fail('built-in', spec.id);
    const checked = builtInTagsAdditions(spec);
    if (Array.isArray(checked)) return { ok: false, errors: checked };
    if (errors.length > 0) return { ok: false, errors };
    const { [spec.id]: _previous, ...others } = library.optionAdditions;
    return {
      ok: true,
      library: {
        ...library,
        optionAdditions:
          checked.additions.length > 0 ? { ...others, [spec.id]: checked.additions } : others,
      },
    };
  }

  const existing = library.custom.find((t) => t.id === spec.id);
  const locked = existing
    ? lockErrors(withOptionAdditions(existing, library.optionAdditions[spec.id]), spec)
    : [];
  if (locked.length > 0 || errors.length > 0) return { ok: false, errors: [...locked, ...errors] };

  // The saved spec already carries every option, so stored additions are now redundant.
  const { [spec.id]: _folded, ...optionAdditions } = library.optionAdditions;
  return {
    ok: true,
    library: {
      ...library,
      custom: existing
        ? library.custom.map((t) => (t.id === spec.id ? spec : t))
        : [...library.custom, spec],
      optionAdditions,
    },
  };
}

function tombstone(spec: TrackSpec): DeletedTrack {
  const keys =
    spec.kind === 'numeric'
      ? (spec.bands ?? []).map((b) => b.key)
      : spec.kind === 'ordinal'
        ? spec.rungs.map((r) => r.key)
        : spec.options.map((o) => o.key);
  return {
    id: spec.id,
    name: spec.name,
    kind: spec.kind,
    keys,
    actionKeys: spec.actions.map((a) => a.key),
  };
}

/** Deletes a custom track, leaving a tombstone so its directives read "was deleted". */
export function deleteTrackFromLibrary(library: TrackLibrary, id: TrackId): LibraryEditResult {
  if (getSystemTrack(id)) return fail('built-in', id);
  const spec = library.custom.find((t) => t.id === id);
  if (!spec) return fail('unknown-track', id);

  const { [id]: additions, ...optionAdditions } = library.optionAdditions;
  return {
    ok: true,
    library: {
      custom: library.custom.filter((t) => t.id !== id),
      optionAdditions,
      deleted: [...library.deleted, tombstone(withOptionAdditions(spec, additions))],
    },
  };
}

/** A copy of a system or custom track (option additions folded in) under `newId`, ready to edit and save. */
export function cloneTrack(library: TrackLibrary, id: TrackId, newId: TrackId): TrackSpec {
  const spec = getSystemTrack(id) ?? library.custom.find((t) => t.id === id);
  if (!spec) throw new Error(`Unknown relationship track ${id}`);
  const full = withOptionAdditions(spec, library.optionAdditions[id]);
  // Saved with the track, so not translated -- written to disk
  return structuredClone({ ...full, id: newId, name: `${spec.name} copy` });
}
