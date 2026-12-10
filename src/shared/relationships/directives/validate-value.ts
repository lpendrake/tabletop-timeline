/**
 * The one place a directive's `amount`/`value` role text is turned into a
 * number and checked against its track: used by `interpret.ts` (resolving a
 * directive, which is how the editor flags a bad value in a blank) and
 * `readable.ts` (formatting one for display). A fractional amount on an integer-step track, or garbage
 * like `1e3`/`0x10`, is rejected here rather than reaching `ResolvedTrack`.
 */

import { ResolvedTrack } from '../resolve.js';
import { t } from '../../i18n/index.js';

/** Strict decimal syntax only — no exponents, no hex, no leading/trailing junk. */
export const STRICT_DECIMAL_RE = /^[+-]?\d+(\.\d+)?$/;

/** Why a role's raw text failed validation — passed straight through by callers, never re-derived from `message`. */
export type ValueValidationCode = 'zero-amount' | 'wrong-type' | 'out-of-range' | 'not-integer';

export type ValueValidation =
  | { ok: true; value: number }
  | { ok: false; code: ValueValidationCode; message: string };

function requiresInteger(track: ResolvedTrack): boolean {
  return track.kind === 'ordinal' || (track.kind === 'numeric' && Number.isInteger(track.step));
}

/**
 * Validates raw text for the `amount` (adjust) or `value` (numeric set) role
 * against a track: strict decimal syntax, non-zero for `amount`, an integer
 * when the track's steps are integral, and — for `value` — within range.
 */
export function validateRoleValue(
  role: 'amount' | 'value',
  raw: string,
  track: ResolvedTrack,
): ValueValidation {
  const trimmed = raw.trim();
  if (!STRICT_DECIMAL_RE.test(trimmed)) {
    return {
      ok: false,
      code: 'wrong-type',
      message: t('relationships:directive.notNumber', { raw }),
    };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n)) {
    return {
      ok: false,
      code: 'wrong-type',
      message: t('relationships:directive.notNumber', { raw }),
    };
  }
  if (requiresInteger(track) && !Number.isInteger(n)) {
    return {
      ok: false,
      code: 'not-integer',
      message: t('relationships:directive.notWhole', { value: n }),
    };
  }
  if (role === 'amount') {
    if (n === 0)
      return { ok: false, code: 'zero-amount', message: t('relationships:directive.zeroAmount') };
    return { ok: true, value: n };
  }
  // role === 'value'
  if (!track.isValidValue(n)) {
    return {
      ok: false,
      code: 'out-of-range',
      message: t('relationships:directive.outOfRange', { value: n, track: track.name }),
    };
  }
  return { ok: true, value: n };
}

export type TrackValueValidation =
  | { ok: true; value: number | string }
  | { ok: false; code: ValueValidationCode | 'unknown-rung'; message: string };

/**
 * Whether raw text is a valid `amount` or `value` for this track: an ordinal
 * Set takes a rung key (the value is the key); everything else is a number
 * checked by `validateRoleValue`.
 */
export function validateTrackValue(
  role: 'amount' | 'value',
  raw: string,
  track: ResolvedTrack,
): TrackValueValidation {
  if (role === 'value' && track.kind === 'ordinal') {
    return track.rungIndex(raw) >= 0
      ? { ok: true, value: raw }
      : {
          ok: false,
          code: 'unknown-rung',
          message: t('relationships:directive.unknownRung', { rung: raw, track: track.name }),
        };
  }
  return validateRoleValue(role, raw, track);
}
