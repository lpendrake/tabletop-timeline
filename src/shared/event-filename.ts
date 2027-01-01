import type { Calendar, CalendarDate } from './calendar/index.js';

/**
 * Event file names: `<date>[T<time>]-<id>-<title-slug>.md`, e.g.
 * `4725-132-ev01-first-contract.md` or `4725-132T143000-ev02-first-contract.md`.
 *
 * The date part sorts files by date in a file browser, the id makes the name
 * unique (two events may share a title and the exact same moment), and the
 * slug keeps the file recognisable without the app. Used by the renderer when
 * it saves or creates an event and by the main process's file-name migration,
 * so both always agree on the name.
 */

/** Names the timeline lists as event files; anything else in `timeline/` is ignored. */
export const SAFE_EVENT_FILENAME_RE = /^[A-Za-z0-9._-]+\.md$/;

/** Characters an id may have and still be placed in a file name, at most 64 of them. */
const FILENAME_SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** A well-formed date part: year, day of year, optional `Thhmmss`. */
const DATE_PART_RE = /^-?\d{4,}-\d{3,}(?:T\d{6})?$/;

const SLUG_MAX_LENGTH = 60;
const DATE_PART_FALLBACK_MAX_LENGTH = 20;
/** Used for the date part or the slug when nothing usable is left. */
const FALLBACK_WORD = 'event';

/** True when `id` can be placed in an event file name as it is. */
export function isFilenameSafeId(id: string): boolean {
  return FILENAME_SAFE_ID_RE.test(id);
}

/** Lower-case, dash-separated `a-z0-9` slug of a title, at most 60 characters. */
export function eventTitleSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/['`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, '');
}

/** Date text the calendar can't place as a month day: keep only file-name-safe date characters. */
function fallbackDatePart(dateText: string): string {
  const safe = dateText
    .trim()
    .replace(/[^0-9T-]/g, '')
    .slice(0, DATE_PART_FALLBACK_MAX_LENGTH);
  return safe || FALLBACK_WORD;
}

/**
 * The date part of an event file name: `YYYY-DDD` (year, day of year, counting
 * intercalary days), with `Thhmmss` appended when the time is not midnight.
 * Date text the calendar can't parse falls back to its file-name-safe characters,
 * and a date too far out of range to print as digits to `event`.
 */
export function eventFilenameDatePart(cal: Calendar, date: CalendarDate | string): string {
  const parsed = typeof date === 'string' ? cal.tryParse(date.trim()) : date;
  if (!parsed) return fallbackDatePart(String(date));

  const absYear = Math.abs(parsed.year);
  const year = (parsed.year < 0 ? '-' : '') + String(absYear).padStart(4, '0');
  const doy = String(cal.dayOfYear(parsed)).padStart(3, '0');
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const time =
    parsed.hour === 0 && parsed.minute === 0 && Math.floor(parsed.second) === 0
      ? ''
      : `T${two(parsed.hour)}${two(parsed.minute)}${two(parsed.second)}`;
  const part = `${year}-${doy}${time}`;
  // A hand-edited date far out of range (e.g. 1e300 seconds) prints in exponent form.
  // The editor can't produce such a date (it refuses dates it can't parse), so the
  // renderer's text fallback and this one never compete for the same file.
  return DATE_PART_RE.test(part) ? part : FALLBACK_WORD;
}

export interface EventFilenameInput {
  /** The event's date, or its date as text the calendar parses (as the editor shows it). */
  date: CalendarDate | string;
  /** The event's permanent id; must pass `isFilenameSafeId`. */
  id: string;
  /** The event's effective title (its H1, else its frontmatter title). */
  title: string;
}

/** The file name an event should have: `<date>[T<time>]-<id>-<title-slug>.md`. */
export function buildEventFilename(cal: Calendar, { date, id, title }: EventFilenameInput) {
  if (!isFilenameSafeId(id)) {
    throw new Error(`Event id cannot be used in a file name: ${JSON.stringify(id)}`);
  }
  const slug = eventTitleSlug(title) || FALLBACK_WORD;
  return `${eventFilenameDatePart(cal, date)}-${id}-${slug}.md`;
}

/**
 * True when `filename` already carries `id` in the id position of the current
 * format: a `YYYY-DDD[Thhmmss]` date part followed by `-<id>-` or `-<id>.md`.
 * Such a file is in the current format even if its slug or date part is stale.
 */
export function hasIdInEventFilename(filename: string, id: string): boolean {
  if (!isFilenameSafeId(id)) return false;
  // A safe id holds no regex metacharacters, so it can go into the pattern as it is.
  return new RegExp(`^-?\\d{4,}-\\d{3,}(?:T\\d{6})?-${id}(?:-.*)?\\.md$`).test(filename);
}
