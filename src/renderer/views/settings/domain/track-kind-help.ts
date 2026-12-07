/**
 * Help copy for the "About track kinds" dialog in the Relationship tracks
 * settings: one paragraph per track kind. Actions are named by their kind as
 * the track editor's kind picker names them (Adjust, Set, Add, Remove), since
 * a track's own action labels are free text; the note/event rules match
 * `allowedActions` in `src/shared/relationships`, and the examples are the
 * built-in tracks. Pure — no IO, no React.
 */
import type { TrackKind } from '../../../../shared/relationships';

/** Shown above the tabs: how to use any track's actions. */
export const TRACK_KIND_HELP_INTRO =
  "Insert a track's actions in any note or event with the / menu › Relationships.";

export const TRACK_KIND_HELP: Record<TrackKind, string> = {
  numeric:
    "A number, like reputation points. It can have a minimum and maximum, and named bands that start at set values (Liked from 5). Actions: Adjust adds or subtracts an amount (PF2E Reputation's Change); Set fixes the value. Notes can only Set, which gives a starting value; events can do both.",
  ordinal:
    "A ladder of named steps, like Hostile → Unfriendly → Indifferent → Friendly → Helpful. Actions: Adjust moves up or down a number of steps (Attitude's Shift); Set jumps to a step. Notes can only Set, which gives a starting step; events can do both.",
  categorical:
    'Labels between two notes, like employee or married. A holder can have several at once. A mutual label, like married, shows on both notes. Actions: Add and Remove. Notes can only Add; events can do both.',
};
