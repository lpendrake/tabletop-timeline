/**
 * Plain data contracts shared between the main process and the renderer over
 * IPC. No behaviour, no IO — just the shapes both sides need to agree on.
 * The renderer must import these from here, never from `src/main/`.
 */

import { OptionSpec } from './spec.js';
import { TrackLibrary } from './registry.js';

export interface InvalidDirectiveEntry {
  path: string;
  /** Absent for a raw parse error, which isn't associated with a well-formed directive. */
  ordinal?: number;
  /** The directive's envelope track id; absent when there is no parsed envelope (raw parse error). */
  trackId?: string;
  from: number;
  to: number;
  messages: string[];
}

export type AddOptionResult =
  | { ok: true; option: OptionSpec; library: TrackLibrary }
  | { ok: false; reason: 'unknown-track' | 'not-categorical' | 'empty-label' };

/**
 * This campaign's defaults for new directives: the holder and observer note
 * ids, and the free text a new directive's amount/value blank starts with.
 * Null when unset.
 */
export interface RelationshipDefaults {
  holder: string | null;
  observer: string | null;
  value: string | null;
}

export type RelationshipDefaultKey = keyof RelationshipDefaults;

export const EMPTY_RELATIONSHIP_DEFAULTS: RelationshipDefaults = {
  holder: null,
  observer: null,
  value: null,
};
