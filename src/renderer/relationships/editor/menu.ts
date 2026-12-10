/**
 * Builds the "Relationships" editor-menu submenu: one entry per enabled
 * track, each nested with its actions. Selecting an action inserts a fresh
 * directive at the menu's target range, its blanks pre-filled from the
 * campaign's defaults (`prefilledValues`). Pure aside from the `onSelect`
 * closures, which only call back into the editor via `EditorMenuContext`.
 */
import type { ContextMenuItem } from '../../shared/context-menu';
import type { EditorMenuContext } from '../../shared/markdown-editor';
import type { PickerOption } from '../../shared/searchable-picker';
import { insertDirective } from './directives';
import { prefilledValues } from '../domain/directive-defaults';
import {
  allowedActions,
  listTracks,
  serialiseTemplate,
  type RelationshipDefaults,
  type TrackLibrary,
} from '../../../shared/relationships';
import { t } from '../../../shared/i18n';

export interface BuildRelationshipMenuItemsOptions {
  library: TrackLibrary;
  /** Ids of tracks this campaign has turned off; omitted from the menu. Defaults to none. */
  disabledTrackIds?: readonly string[];
  /** Whether this host is a note (undated) or an event. Defaults to `'event'`
   * (the permissive context) — see `allowedActions`/AGENTS.md: a note may
   * only Set/Add, never Change/Shift/Remove. */
  place?: 'note' | 'event';
  /** The campaign's defaults new directives start with. */
  defaults: RelationshipDefaults;
  /** The campaign's notes, read on insert, so a default note that no longer exists is skipped. */
  noteOptions: () => readonly PickerOption[];
}

export function buildRelationshipMenuItems(
  ctx: EditorMenuContext,
  options: BuildRelationshipMenuItemsOptions,
): ContextMenuItem[] {
  const disabled = new Set(options.disabledTrackIds ?? []);
  const place = options.place ?? 'event';
  const tracks = listTracks(options.library).filter((track) => !disabled.has(track.id));
  if (tracks.length === 0) return [];

  const trackItems: ContextMenuItem[] = tracks
    .map((track) => ({ track, actions: allowedActions(track, place) }))
    .filter(({ actions }) => actions.length > 0)
    .map(({ track, actions }) => ({
      kind: 'submenu' as const,
      label: track.name,
      items: actions.map((action) => ({
        kind: 'action' as const,
        label: action.label,
        keywords: [track.name, action.label],
        onSelect: () => {
          const noteIds = new Set(options.noteOptions().map((o) => o.id));
          const values = prefilledValues({ track, action, defaults: options.defaults, noteIds });
          const text = serialiseTemplate(track.id, action.key, action.template, values);
          insertDirective(ctx.view, ctx.from, ctx.to, text);
        },
      })),
    }));

  if (trackItems.length === 0) return [];

  return [
    {
      kind: 'submenu',
      label: t('relationships:editor.menu'),
      items: trackItems,
    },
  ];
}
