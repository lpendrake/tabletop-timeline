/**
 * Help copy for the "About track kinds" dialog in the Relationship tracks
 * settings: one paragraph per track kind (`settings:trackKindHelp.*`). Actions
 * are named by their kind as the track editor's kind picker names them (Adjust,
 * Set, Add, Remove), since a track's own action labels are free text; the
 * note/event rules match `allowedActions` in `src/shared/relationships`, and
 * the examples are the built-in tracks. Pure — no IO, no React.
 */
import type { TrackKind } from '../../../../shared/relationships';
import { t } from '../../../../shared/i18n';

/** Shown above the tabs: how to use any track's actions. */
export function trackKindHelpIntro(): string {
  return t('settings:trackKindHelp.intro');
}

export function trackKindHelp(kind: TrackKind): string {
  return t(`settings:trackKindHelp.${kind}`);
}
