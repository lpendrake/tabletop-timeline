import { type CalendarDate } from '../../../shared/calendar';
import { t } from '../../../shared/i18n';
import { CalendarProvider } from './provider';

// ---------------------------------------------------------------------------
// Backward-compat adapter
// ---------------------------------------------------------------------------

/** Shape of the legacy Golarion date object used by existing consumers. */
type LegacyDate = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function toCalendarDate(d: CalendarDate | LegacyDate): CalendarDate {
  return 'kind' in d ? d : { kind: 'month', ...d };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function hhmm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function hasTime(d: CalendarDate): boolean {
  return d.hour !== 0 || d.minute !== 0 || d.second !== 0;
}

/** The day of the month as an ordinal in the UI language ("4th"). */
function ordinalDay(day: number): string {
  return t('dates:ordinal', { count: day, ordinal: true });
}

/** "<date> — <time>" in the UI language's phrasing. */
function withTime(date: string, time: string): string {
  return t('dates:inGame.withTime', { date, time });
}

/** "<date>, <time>" in the UI language's phrasing. */
function cardWithTime(date: string, time: string): string {
  return t('dates:inGame.cardWithTime', { date, time });
}

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------

/** "Wealday, 4th of Desnus, 4726 AR — 18:30" */
export function formatExpanded(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);
  const era = cal.eraFor(d.year);

  let s: string;
  if (d.kind === 'intercalary') {
    s = t('dates:inGame.nameCommaYearEra', {
      name: cal.intercalaryName(d.intercalaryIndex),
      year: d.year,
      era: era.suffix,
    });
  } else {
    const idx = cal.weekdayIndex(d);
    const parts = {
      dayOrdinal: ordinalDay(d.day),
      month: cal.monthName(d.month),
      year: d.year,
      era: era.suffix,
    };
    s =
      idx !== null
        ? t('dates:inGame.expandedWithWeekday', { ...parts, weekday: cal.weekdayName(idx) })
        : t('dates:inGame.expanded', parts);
  }
  return hasTime(d) ? withTime(s, hhmm(d.hour, d.minute)) : s;
}

/** "Wea 4 Desnus 4726" */
export function formatCompact(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);

  if (d.kind === 'intercalary') {
    return t('dates:inGame.nameYear', {
      name: cal.intercalaryName(d.intercalaryIndex),
      year: d.year,
    });
  }

  const idx = cal.weekdayIndex(d);
  const parts = { day: d.day, month: cal.monthName(d.month), year: d.year };
  return idx !== null
    ? t('dates:inGame.weekdayDayMonthYear', { ...parts, weekday: cal.weekdayAbbrev(idx) })
    : t('dates:inGame.dayMonthYear', parts);
}

/**
 * "12 Lamashan 4725" / "12 Lam 4725" with `shortMonth` — no weekday, always the year.
 * Intercalary days show their name (first 3 letters when `shortMonth`) and the year.
 */
export function formatDayMonthYear(
  date: CalendarDate | LegacyDate,
  opts: { shortMonth?: boolean } = {},
): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);

  if (d.kind === 'intercalary') {
    const name = cal.intercalaryName(d.intercalaryIndex);
    return t('dates:inGame.nameYear', {
      name: opts.shortMonth ? name.slice(0, 3) : name,
      year: d.year,
    });
  }

  const month = opts.shortMonth ? cal.monthAbbrev(d.month) : cal.monthName(d.month);
  return t('dates:inGame.dayMonthYear', { day: d.day, month, year: d.year });
}

/** "Wea 4 Desnus 4726" or "Wea 4 Desnus 4726 — 18:30" when time is set */
export function formatCompactWithTime(date: CalendarDate | LegacyDate): string {
  const d = toCalendarDate(date);
  const base = formatCompact(d);
  return hasTime(d) ? withTime(base, hhmm(d.hour, d.minute)) : base;
}

/** "4726, Desnus, 4th (Wea)" or "4726, Desnus, 4th (Wea), 01:30" when time is set */
export function formatCardFace(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);

  let s: string;
  if (d.kind === 'intercalary') {
    s = t('dates:inGame.cardFaceIntercalary', {
      year: d.year,
      name: cal.intercalaryName(d.intercalaryIndex),
    });
  } else {
    const idx = cal.weekdayIndex(d);
    const parts = { year: d.year, month: cal.monthName(d.month), dayOrdinal: ordinalDay(d.day) };
    s =
      idx !== null
        ? t('dates:inGame.cardFaceWithWeekday', { ...parts, weekday: cal.weekdayAbbrev(idx) })
        : t('dates:inGame.cardFace', parts);
  }
  return hasTime(d) ? cardWithTime(s, hhmm(d.hour, d.minute)) : s;
}

/** "Wea 4 Desnus" — axis major tick (used by tooltips/labels outside the axis) */
export function formatAxisDay(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);

  if (d.kind === 'intercalary') {
    return cal.intercalaryName(d.intercalaryIndex);
  }

  const idx = cal.weekdayIndex(d);
  const parts = { day: d.day, month: cal.monthName(d.month) };
  return idx !== null
    ? t('dates:inGame.weekdayDayMonth', { ...parts, weekday: cal.weekdayAbbrev(idx) })
    : t('dates:inGame.dayMonth', parts);
}

/** "Wea 4" / "4" — axis tick label, detail level driven by zoom */
export function formatAxisDayTick(
  date: CalendarDate | LegacyDate,
  level: 'full' | 'short',
): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);

  if (level === 'short') {
    if (d.kind === 'intercalary') return cal.intercalaryName(d.intercalaryIndex).slice(0, 3);
    return `${d.day}`;
  }

  if (d.kind === 'intercalary') {
    return cal.intercalaryName(d.intercalaryIndex);
  }

  const idx = cal.weekdayIndex(d);
  return idx !== null
    ? t('dates:inGame.weekdayDay', { weekday: cal.weekdayAbbrev(idx), day: d.day })
    : `${d.day}`;
}

/** A day tick label split around its weekday abbreviation; `weekday` is empty when there is nothing to colour. */
export interface WeekdayTickParts {
  readonly before: string;
  readonly weekday: string;
  readonly after: string;
}

/** Finds the weekday abbreviation inside the (translated) tick label, wherever the language places it. */
export function splitWeekdayTick(label: string, abbrev: string): WeekdayTickParts {
  const at = abbrev === '' ? -1 : label.indexOf(abbrev);
  if (at < 0) return { before: label, weekday: '', after: '' };
  return {
    before: label.slice(0, at),
    weekday: abbrev,
    after: label.slice(at + abbrev.length),
  };
}

/** "09:00" — axis minor tick */
export function formatAxisHour(date: CalendarDate | LegacyDate, shorten: boolean = false): string {
  const d = toCalendarDate(date);
  const hour = String(d.hour).padStart(2, '0');
  if (shorten && d.minute === 0) return hour;
  return `${hour}:${String(d.minute).padStart(2, '0')}`;
}

/** "Desnus 4th, Wealday, 4726 AR" — floating header (day) */
export function formatFloatingDay(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);
  const era = cal.eraFor(d.year);

  if (d.kind === 'intercalary') {
    return t('dates:inGame.nameCommaYearEra', {
      name: cal.intercalaryName(d.intercalaryIndex),
      year: d.year,
      era: era.suffix,
    });
  }

  const idx = cal.weekdayIndex(d);
  const parts = {
    month: cal.monthName(d.month),
    dayOrdinal: ordinalDay(d.day),
    year: d.year,
    era: era.suffix,
  };
  return idx !== null
    ? t('dates:inGame.floatingDayWithWeekday', { ...parts, weekday: cal.weekdayName(idx) })
    : t('dates:inGame.floatingDay', parts);
}

/** "Desnus 4726 AR" — floating header (month) */
export function formatFloatingMonth(date: CalendarDate | LegacyDate): string {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);
  const era = cal.eraFor(d.year);
  const name =
    d.kind === 'intercalary' ? cal.intercalaryName(d.intercalaryIndex) : cal.monthName(d.month);
  return t('dates:inGame.nameYearEra', { name, year: d.year, era: era.suffix });
}

/** Now-marker label: ["4th of Desnus", "4726 AR"] + optional "15:00" */
export function formatNowMarker(date: CalendarDate | LegacyDate): [string, string, string | null] {
  const cal = CalendarProvider.get();
  const d = toCalendarDate(date);
  const era = cal.eraFor(d.year);
  const yearStr = t('dates:inGame.yearEra', { year: d.year, era: era.suffix });
  const time = d.hour !== 0 || d.minute !== 0 ? hhmm(d.hour, d.minute) : null;

  if (d.kind === 'intercalary') {
    return [cal.intercalaryName(d.intercalaryIndex), yearStr, time];
  }

  const dayMonth = t('dates:inGame.dayOfMonth', {
    dayOrdinal: ordinalDay(d.day),
    month: cal.monthName(d.month),
  });
  return [dayMonth, yearStr, time];
}
