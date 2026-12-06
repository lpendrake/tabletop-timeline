import {
  RELATIONSHIP_TAGS_ID,
  SYSTEM_TRACKS,
  SYSTEM_TRACK_IDS,
  type TrackKind,
  type TrackLibrary,
} from '../../../../shared/relationships';

export interface TrackRow {
  id: string;
  name: string;
  kind: TrackKind;
  builtIn: boolean;
  enabled: boolean;
  /** Whether the track opens in the editor (of the built-ins, only Relationship tags, for its added options). */
  editable: boolean;
  /** Whether the track can be deleted: every track but a built-in. */
  deletable: boolean;
}

/** One row per built-in and custom track (even a custom one that no longer compiles, so it can be fixed, disabled or deleted), built-ins first; a track is enabled unless this campaign disabled it. */
export function trackRows(library: TrackLibrary, disabledIds: readonly string[]): TrackRow[] {
  return [...SYSTEM_TRACKS, ...library.custom].map((track) => {
    const builtIn = SYSTEM_TRACK_IDS.includes(track.id);
    return {
      id: track.id,
      name: track.name,
      kind: track.kind,
      builtIn,
      enabled: !disabledIds.includes(track.id),
      editable: !builtIn || track.id === RELATIONSHIP_TAGS_ID,
      deletable: !builtIn,
    };
  });
}
