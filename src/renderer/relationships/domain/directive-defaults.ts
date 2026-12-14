/**
 * Which blanks of a new directive start filled from the campaign's defaults.
 * Pure: the menu passes the result to `serialiseTemplate`.
 */
import {
  extractBlanks,
  noteRoleValue,
  validateTrackValue,
  type RelationshipDefaults,
  type ResolvedAction,
  type ResolvedTrack,
  type Role,
} from '../../../shared/relationships';

/**
 * The value default as written into an amount or value blank, or null where
 * it isn't valid for the track. An ordinal Set accepts a rung's key or label
 * in any case and is written as the key.
 */
function defaultFor(role: 'amount' | 'value', raw: string, track: ResolvedTrack): string | null {
  let text = raw;
  if (role === 'value' && track.kind === 'ordinal') {
    const wanted = raw.toLowerCase();
    const rung = track.rungs.find(
      (r) => r.key.toLowerCase() === wanted || r.label.toLowerCase() === wanted,
    );
    if (!rung) return null;
    text = rung.key;
  }
  return validateTrackValue(role, text, track).ok ? text : null;
}

/**
 * The values a new directive of `action` starts with: the default holder and
 * observer in their blanks when those notes still exist (`noteIds`), and the
 * default value in an amount or value blank where it is valid for the track
 * (`defaultFor`).
 * Every other blank, and any default that doesn't apply, is left out (empty).
 */
export function prefilledValues(input: {
  track: ResolvedTrack;
  action: ResolvedAction;
  defaults: RelationshipDefaults;
  noteIds: ReadonlySet<string>;
}): Partial<Record<Role, string>> {
  const { track, action, defaults, noteIds } = input;
  const values: Partial<Record<Role, string>> = {};
  for (const { role } of extractBlanks(action.template)) {
    if (role === 'holder' || role === 'observer') {
      const id = defaults[role];
      if (id && noteIds.has(id)) values[role] = noteRoleValue(id);
    } else if (role === 'amount' || role === 'value') {
      const raw = defaults.value?.trim();
      const text = raw ? defaultFor(role, raw, track) : null;
      if (text) values[role] = text;
    }
  }
  return values;
}
