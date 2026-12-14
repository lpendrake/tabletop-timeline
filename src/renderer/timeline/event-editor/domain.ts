import { CalendarProvider } from '../calendar/provider';
import type { Event, EventFrontmatter } from '../data/types';
import { ThemeProvider } from '../../theme';
import { weekdayColor } from '../render/cards';
import type { WeekdayColors } from '../../theme/types';
import {
  extractWikiLinkIds,
  syncEntityTags,
  isSessionTag,
  isValidCustomTag,
  formatEntityTag,
  resolveEntityTagLabel,
} from '../../../shared/entity-tags';
import { extractH1 } from '../../../shared/frontmatter';
import { buildEventFilename, isFilenameSafeId } from '../../../shared/event-filename';
import { generateShortId } from '../../../shared/ids';
import { t } from '../../../shared/i18n';

export interface EditorBuffer {
  title: string;
  date: string;
  tagsText: string;
  color: string;
  body: string;
  id?: string;
  tagLabelOverride: string;
  linkLabelOverride: string;
  systemTags: string[];
}

/**
 * The event the editor has open. `sessionId` identifies one editing session
 * and stays stable across a rename — it (not the filename) is what the
 * modal's React key is derived from, so a save that renames the underlying
 * file does not remount the editor mid-edit.
 */
export interface EditorMode {
  sessionId: number;
  filename: string;
  initialCursor?: number;
}

export type { ColorPreset } from '../../theme';

export function emptyBuffer(initialDate?: string): EditorBuffer {
  return {
    title: '',
    date: initialDate ?? '',
    tagsText: '',
    color: '',
    body: '',
    tagLabelOverride: '',
    linkLabelOverride: '',
    systemTags: [],
  };
}

function normalizeDateText(raw: string): string {
  const cal = CalendarProvider.get();
  const parsed = cal.tryParse(raw.trim());
  return parsed ? cal.format(parsed) : raw.trim();
}

export function bufferFromEvent(ev: Event): EditorBuffer {
  const cal = CalendarProvider.get();
  const dateText =
    ev.epochSeconds != null
      ? cal.format(cal.fromEpochSeconds(ev.epochSeconds))
      : normalizeDateText(ev.date ?? '');
  return {
    title: ev.title,
    date: dateText,
    tagsText: (ev.tags ?? []).filter(isValidCustomTag).join(', '),
    color: ev.color ?? '',
    body: ev.body,
    id: ev.id,
    tagLabelOverride: ev.tagLabelOverride ?? '',
    linkLabelOverride: ev.linkLabelOverride ?? '',
    systemTags: (ev.tags ?? []).filter(isSessionTag),
  };
}

export function parseTagsText(tagsText: string): string[] {
  return tagsText
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

export function hasReservedTagPrefix(tagsText: string): boolean {
  return parseTagsText(tagsText).some((t) => !isValidCustomTag(t));
}

export function addTagsToText(currentText: string, input: string): string {
  const existing = new Set(parseTagsText(currentText));
  const toAdd = parseTagsText(input)
    .filter(isValidCustomTag)
    .filter((t) => !existing.has(t));
  if (toAdd.length === 0) return currentText;
  return [...parseTagsText(currentText), ...toAdd].join(', ');
}

export function removeTagFromText(currentText: string, tag: string): string {
  return parseTagsText(currentText)
    .filter((t) => t !== tag)
    .join(', ');
}

/**
 * The title that drives display, links, and tags: the body's first H1 if
 * present, otherwise the buffer's title field. Trimmed. This is the single
 * source of truth the editor should show for the effective title — the H1
 * wins so the override placeholders and saved frontmatter stay in sync with
 * what the user actually typed in the body.
 */
export function effectiveTitle(buf: EditorBuffer): string {
  return (extractH1(buf.body) ?? buf.title).trim();
}

export function bufferToFrontmatter(buf: EditorBuffer): EventFrontmatter {
  const cal = CalendarProvider.get();
  const tags = parseTagsText(buf.tagsText).filter(isValidCustomTag);
  const linkedIds = extractWikiLinkIds(buf.body);
  const syncedTags = syncEntityTags(tags, linkedIds);
  const allTags = [...syncedTags, ...buf.systemTags];
  const fm: EventFrontmatter = {
    title: effectiveTitle(buf),
  };
  const parsed = cal.tryParse(buf.date.trim());
  if (parsed) fm.epochSeconds = cal.toEpochSeconds(parsed);
  if (allTags.length > 0) fm.tags = allTags;
  if (buf.color) fm.color = buf.color;
  if (buf.id) fm.id = buf.id;
  if (buf.tagLabelOverride.trim()) fm.tagLabelOverride = buf.tagLabelOverride.trim();
  if (buf.linkLabelOverride.trim()) fm.linkLabelOverride = buf.linkLabelOverride.trim();
  return fm;
}

export function validateBuffer(buf: EditorBuffer): string | null {
  if (!effectiveTitle(buf)) return t('events:validation.titleRequired');
  if (!buf.date.trim()) return t('events:validation.dateRequired');
  const cal = CalendarProvider.get();
  const parsed = cal.tryParse(buf.date.trim());
  if (!parsed) return t('events:validation.dateInvalid', { date: buf.date.trim() });
  return null;
}

function filenameFor(buf: EditorBuffer, id: string): string {
  return buildEventFilename(CalendarProvider.get(), {
    dateText: buf.date,
    id,
    title: extractH1(buf.body) ?? buf.title,
  });
}

/**
 * The file name the event should be saved under (see `src/shared/event-filename.ts`),
 * or `undefined` when the buffer has no id that can go in a file name — the event
 * then keeps its current file name.
 */
export function deriveFilename(buf: EditorBuffer): string | undefined {
  if (!buf.id || !isFilenameSafeId(buf.id)) return undefined;
  return filenameFor(buf, buf.id);
}

/**
 * Frontmatter and file name for a new event titled `title`, with a fresh id
 * that is not in `knownIds` (every entity id in the campaign).
 */
export function newEventDraft(
  title: string,
  knownIds: ReadonlySet<string>,
  initialDate?: string,
): { frontmatter: EventFrontmatter; filename: string } {
  const id = generateShortId(knownIds);
  const buf: EditorBuffer = { ...emptyBuffer(initialDate), title, id };
  return { frontmatter: bufferToFrontmatter(buf), filename: filenameFor(buf, id) };
}

/**
 * The weekday-default colour an event would display for the given date, or
 * null if the date can't be parsed. Mirrors the timeline's fallback when an
 * event has no explicit colour.
 */
export function weekdayColorForDateText(dateText: string, weekdays: WeekdayColors): string | null {
  const cal = CalendarProvider.get();
  const d = cal.tryParse(dateText);
  return d ? weekdayColor(d, weekdays) : null;
}

/** Returns the <select> value for the color field (or '__custom__' for non-preset hex). */
export function getColorPresetValue(color: string): string {
  if (!color) return '';
  const presets = ThemeProvider.get().timeline.eventColorPresets;
  if (presets.some((p) => p.value === color && p.value !== '__custom__')) return color;
  return '__custom__';
}

export interface TagChip {
  raw: string;
  display: string;
  isEntity: boolean;
}

export function buildTagChips(
  tagsText: string,
  body: string,
  entityTagLabelMap: Map<string, string>,
  systemTags: string[] = [],
): TagChip[] {
  const customChips = parseTagsText(tagsText).map((t) => ({ raw: t, display: t, isEntity: false }));
  const sysChips = systemTags.map((t) => ({ raw: t, display: t, isEntity: false }));
  const entityChips = extractWikiLinkIds(body).map((id) => {
    const raw = formatEntityTag(id);
    const { display } = resolveEntityTagLabel(raw, entityTagLabelMap);
    return { raw, display, isEntity: true };
  });
  return [...customChips, ...sysChips, ...entityChips];
}
