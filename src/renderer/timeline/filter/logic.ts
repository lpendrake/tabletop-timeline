import type { EventListItem, Session } from '../data/types';
import { CalendarProvider } from '../calendar/provider';
import { computeSessionLabel } from '../render/session-bands';
import type { DateField, TagFilter, DateFilter, Filter, FilterState } from './types';
import { resolveEntityTagLabel, isSessionTag } from '../../../shared/entity-tags';
import { t } from '../../../shared/i18n';

export interface TagInfo {
  raw: string;
  display: string;
  isEntity: boolean;
}

export function makeInitialFilterState(): FilterState {
  return { filters: [] };
}

export function applyFilters(
  events: EventListItem[],
  state: FilterState,
  sessions: Session[] = [],
): EventListItem[] {
  const active = state.filters.filter((f) => f.enabled);
  if (active.length === 0) return events.slice();
  return events.filter((ev) => active.every((f) => matchesFilter(ev, f, sessions)));
}

export function matchesFilter(
  event: EventListItem,
  filter: Filter,
  sessions: Session[] = [],
): boolean {
  if (filter.type === 'tag') return matchesTagFilter(event, filter);
  return matchesDateFilter(event, filter, sessions);
}

function matchesTagFilter(event: EventListItem, filter: TagFilter): boolean {
  if (filter.tags.length === 0) return true;
  const eventTags = new Set(event.tags ?? []);
  return filter.tags.some((t) => eventTags.has(t));
}

function matchesDateFilter(event: EventListItem, filter: DateFilter, sessions: Session[]): boolean {
  if (!filter.from && !filter.to) return true;

  if (filter.field === 'in-game') {
    const cal = CalendarProvider.get();
    const parsedFallback =
      event.epochSeconds === undefined && event.date ? cal.tryParse(event.date) : null;
    if (event.epochSeconds === undefined && !parsedFallback) return false;
    const sec =
      event.epochSeconds !== undefined ? event.epochSeconds : cal.toEpochSeconds(parsedFallback!);
    const fromParsed = filter.from ? cal.tryParse(filter.from) : null;
    const toParsed = filter.to ? cal.tryParse(filter.to) : null;
    const fromSec = fromParsed ? cal.toEpochSeconds(fromParsed) : null;
    const toSec = toParsed ? cal.toEpochSeconds(toParsed) + cal.secondsPerDay() : null;
    if (fromSec !== null && sec < fromSec) return false;
    if (toSec !== null && sec >= toSec) return false;
    return true;
  }

  if (filter.field === 'session') {
    const seshTags = new Set((event.tags ?? []).filter(isSessionTag));
    if (seshTags.size === 0) return false;
    for (const session of sessions) {
      const label = computeSessionLabel(session, sessions);
      if (!seshTags.has(`sesh:${label}`)) continue;
      const realDate = session.realStart.slice(0, 10);
      if (withinDayRange(realDate, filter.from, filter.to)) return true;
    }
    return false;
  }

  // creation — real-world mtime
  const mtimeDay = toUTCDateOnly(event.mtime);
  if (!mtimeDay) return false;
  return withinDayRange(mtimeDay, filter.from, filter.to);
}

function withinDayRange(day: string, from: string | null, to: string | null): boolean {
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function toUTCDateOnly(isoOrRFC: string): string {
  const d = new Date(isoOrRFC);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function filterSummary(f: Filter, entityTagLabels?: Map<string, string>): string {
  if (f.type === 'tag') {
    if (f.tags.length === 0) return t('events:filter.summary.noTags');
    const displayTags = f.tags.map((tag) => resolveEntityTagLabel(tag, entityTagLabels).display);
    return t('events:filter.summary.tags', {
      count: displayTags.length,
      list: displayTags.join(t('events:filter.summary.tagSeparator')),
    });
  }
  const field = t(`events:filter.field.${f.field}`);
  if (!f.from && !f.to) return t('events:filter.summary.any', { field });
  if (f.from && f.to) return t('events:filter.summary.range', { field, from: f.from, to: f.to });
  if (f.from) return t('events:filter.summary.from', { field, from: f.from });
  return t('events:filter.summary.to', { field, to: f.to });
}

export function newFilterId(): string {
  return 'f_' + Math.random().toString(36).slice(2, 10);
}

export function collectAllTags(
  events: EventListItem[],
  entityTagLabels?: Map<string, string>,
): TagInfo[] {
  const rawSet = new Set<string>();
  for (const ev of events) for (const t of ev.tags ?? []) rawSet.add(t);
  return [...rawSet]
    .map((raw) => ({ raw, ...resolveEntityTagLabel(raw, entityTagLabels) }))
    .sort((a, b) => a.display.localeCompare(b.display));
}

export function nowForField(field: DateField, inGameNow: string, realWorldNow: string): string {
  const source = field === 'in-game' ? inGameNow : realWorldNow;
  return source.slice(0, 10);
}
