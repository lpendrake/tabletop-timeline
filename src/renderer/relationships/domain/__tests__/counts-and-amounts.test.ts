import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../../../../shared/i18n';
import { installTestLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { yearCountLabel, yearMatchLabel } from '../history-years';
import { formatNumber, formatSigned } from '../row-display';
import { problemsLabel, tabMeta } from '../tabs';

// Russian has three plural forms and a decimal comma, so it shows both rules at work.
const RU = {
  relationships: {
    problems: {
      count_one: '{{count}} проблема',
      count_few: '{{count}} проблемы',
      count_many: '{{count}} проблем',
      count_other: '{{count}} проблемы',
    },
    history: {
      entries_one: '{{count}} запись',
      entries_few: '{{count}} записи',
      entries_many: '{{count}} записей',
      entries_other: '{{count}} записи',
      entriesScheduled_one: '{{count}} запись · запланировано',
      entriesScheduled_few: '{{count}} записи · запланировано',
      entriesScheduled_many: '{{count}} записей · запланировано',
      entriesScheduled_other: '{{count}} записи · запланировано',
      matches_one: '· {{count}} совпадение',
      matches_few: '· {{count}} совпадения',
      matches_many: '· {{count}} совпадений',
      matches_other: '· {{count}} совпадения',
    },
    tabs: {
      meta: '{{kind}} · {{count}}',
      kind: { numeric: 'числовой', ordinal: 'порядковый', categorical: 'категориальный' },
    },
  },
};

let restore: (() => Promise<void>) | null = null;

beforeEach(async () => {
  vi.stubGlobal('navigator', { languages: ['ru-RU'] });
  restore = installTestLocale('ru', RU);
  await i18n.changeLanguage('ru');
});

afterEach(async () => {
  await restore?.();
  vi.unstubAllGlobals();
});

describe('counts and signed amounts', () => {
  it("Counts and signed amounts use plural rules and the user's number format", () => {
    expect([1, 2, 5, 21].map((n) => problemsLabel(n))).toEqual([
      '1 проблема',
      '2 проблемы',
      '5 проблем',
      '21 проблема',
    ]);
    expect(yearCountLabel({ count: 2, allFuture: false })).toBe('2 записи');
    expect(yearCountLabel({ count: 5, allFuture: true })).toBe('5 записей · запланировано');
    expect(yearMatchLabel({ hits: 3 })).toBe('· 3 совпадения');
    expect(tabMeta({ trackId: 'x', name: 'X', kind: 'numeric', count: 33 })).toBe('числовой · 33');

    expect(formatSigned(1.5)).toBe('+1,5');
    expect(formatSigned(-1.5)).toBe('−1,5');
    expect(formatNumber(1234)).toBe('1234');
    expect(formatSigned(0)).toBe('0');
  });
});
