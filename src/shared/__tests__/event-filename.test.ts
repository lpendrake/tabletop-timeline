import { describe, it, expect } from 'vitest';
import { createCalendar, golarionSpec } from '../calendar';
import {
  buildEventFilename,
  eventFilenameDatePart,
  eventTitleSlug,
  hasIdInEventFilename,
  isFilenameSafeId,
} from '../event-filename';

const cal = createCalendar(golarionSpec);

function name(dateText: string, title: string, id = 'ev01'): string {
  return buildEventFilename(cal, { date: dateText, id, title });
}

describe('eventFilenameDatePart', () => {
  // Golarion 4726-05-04: Jan(31) + Feb(28) + Mar(31) + Apr(30) + 4 = day 124.
  it('uses the year and day of year', () => {
    expect(eventFilenameDatePart(cal, '4726-05-04')).toBe('4726-124');
  });

  it('appends Thhmmss when the time is not midnight', () => {
    expect(eventFilenameDatePart(cal, '4726-05-04T09:30:00')).toBe('4726-124T093000');
  });

  it('leaves the time out at midnight', () => {
    expect(eventFilenameDatePart(cal, '4726-05-04T00:00:00')).toBe('4726-124');
  });

  it('numbers the first and last day of a non-leap year 001 and 365', () => {
    expect(eventFilenameDatePart(cal, '4726-01-01')).toBe('4726-001');
    expect(eventFilenameDatePart(cal, '4726-12-31')).toBe('4726-365');
  });

  it('turns a legacy ISO timestamp into the date part without "." or "Z"', () => {
    // 4726-05-08 is day 128; midnight collapses to the date only.
    expect(eventFilenameDatePart(cal, '4726-05-08T00:00:00.000Z')).toBe('4726-128');
  });

  it('falls back to "event" for a date too far out of range to print as digits', () => {
    expect(eventFilenameDatePart(cal, cal.fromEpochSeconds(1e300))).toBe('event');
  });

  it('drops fractions of a second', () => {
    const at = cal.toEpochSeconds(cal.tryParse('4726-05-04T09:30:00')!) + 0.25;
    expect(eventFilenameDatePart(cal, cal.fromEpochSeconds(at))).toBe('4726-124T093000');
  });

  it('takes a parsed date as well as date text', () => {
    expect(eventFilenameDatePart(cal, cal.tryParse('4726-05-04T09:30:00')!)).toBe(
      '4726-124T093000',
    );
  });

  it('keeps only file-name-safe date characters for unparseable text', () => {
    expect(eventFilenameDatePart(cal, 'not a date 12')).toBe('12');
    expect(eventFilenameDatePart(cal, 'no digits')).toBe('event');
  });
});

describe('eventTitleSlug', () => {
  it('strips apostrophes', () => {
    expect(eventTitleSlug("It's Time")).toBe('its-time');
  });

  it('replaces runs of other characters with one dash and trims dashes', () => {
    expect(eventTitleSlug('Battle!!! At Dawn')).toBe('battle-at-dawn');
    expect(eventTitleSlug('---Test---')).toBe('test');
  });

  it('is at most 60 characters', () => {
    expect(eventTitleSlug('a'.repeat(80))).toHaveLength(60);
  });

  it('never ends in a dash after cutting a long title', () => {
    expect(eventTitleSlug(`${'a'.repeat(59)} bcd`)).toBe('a'.repeat(59));
  });
});

describe('buildEventFilename', () => {
  it('is <date>-<id>-<slug>.md', () => {
    expect(name('4725-05-12', 'First Contract')).toBe('4725-132-ev01-first-contract.md');
  });

  it('is <date>T<time>-<id>-<slug>.md for a timed event', () => {
    expect(name('4725-05-12T14:30:00', 'First Contract', 'ev02')).toBe(
      '4725-132T143000-ev02-first-contract.md',
    );
  });

  it('uses "event" when the title has no slug characters', () => {
    expect(name('4726-05-04', '')).toBe('4726-124-ev01-event.md');
  });

  it('gives same-titled events at the same moment different names', () => {
    expect(name('4726-05-04T09:30:00', 'Same', 'aaaa')).not.toBe(
      name('4726-05-04T09:30:00', 'Same', 'bbbb'),
    );
  });

  it('always produces a name the timeline lists', () => {
    expect(name('4726-05-04', 'Test Event!? ünïcode')).toMatch(/^[A-Za-z0-9._-]+\.md$/);
  });

  it('refuses an id that cannot go in a file name', () => {
    expect(() => name('4726-05-04', 'x', '../ab')).toThrow();
    expect(() => name('4726-05-04', 'x', '')).toThrow();
  });
});

describe('isFilenameSafeId', () => {
  it('accepts short ids and UUIDs, refuses path characters and blanks', () => {
    expect(isFilenameSafeId('ab12')).toBe(true);
    expect(isFilenameSafeId('3f2a9c1e-5b7d-4e0a-9c8b-1d2e3f4a5b6c')).toBe(true);
    expect(isFilenameSafeId('a/b')).toBe(false);
    expect(isFilenameSafeId('a.b')).toBe(false);
    expect(isFilenameSafeId('a b')).toBe(false);
    expect(isFilenameSafeId('')).toBe(false);
    expect(isFilenameSafeId('a'.repeat(64))).toBe(true);
    expect(isFilenameSafeId('a'.repeat(65))).toBe(false);
  });
});

describe('hasIdInEventFilename', () => {
  it('is true when the id follows the date part', () => {
    expect(hasIdInEventFilename('4725-132-ev01-first-contract.md', 'ev01')).toBe(true);
    expect(hasIdInEventFilename('4725-132T143000-ev01-first-contract.md', 'ev01')).toBe(true);
    expect(hasIdInEventFilename('-0005-001-ev01-ancient.md', 'ev01')).toBe(true);
  });

  it('is false for the old format', () => {
    expect(hasIdInEventFilename('4725-132-first-contract.md', 'ev01')).toBe(false);
  });

  it('is false when the id appears only inside the slug', () => {
    expect(hasIdInEventFilename('4725-132-the-ev01-story.md', 'ev01')).toBe(false);
  });

  it('is false for a different id or a longer word that starts with the id', () => {
    expect(hasIdInEventFilename('4725-132-ev02-first-contract.md', 'ev01')).toBe(false);
    expect(hasIdInEventFilename('4725-132-ev01x-first-contract.md', 'ev01')).toBe(false);
  });
});
