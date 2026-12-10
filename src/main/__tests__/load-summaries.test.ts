import { describe, it, expect, afterEach } from 'vitest';
import { installPseudoLocale } from '../../shared/i18n/__tests__/pseudo-locale.js';
import { t } from '../../shared/i18n/index.js';
import { summarizeList } from '../campaign-loader.js';
import { summarizeSkipped } from '../entity-index.js';

let restoreLanguage: (() => Promise<void>) | undefined;

afterEach(async () => {
  await restoreLanguage?.();
  restoreLanguage = undefined;
});

describe('campaign load text', () => {
  it('Campaign load task names and summaries are written in the current language', async () => {
    restoreLanguage = await installPseudoLocale();

    expect(t('main:loading.buildingEntityIndex')).toBe('⟦Building entity index⟧');
    expect(t('main:loading.buildingRelationshipIndex')).toBe('⟦Building relationship index⟧');
    expect(summarizeSkipped([{ path: 'notes/a.md', reason: 'bad yaml' }])).toBe(
      '⟦1 file skipped:⟧\nnotes/a.md (bad yaml)',
    );
    const lines = Array.from({ length: 7 }, (_, i) => `line ${i}`);
    expect(summarizeList('Heading', lines).split('\n').pop()).toBe('⟦...and 2 more⟧');
  });

  it('Load summaries use plural rules', () => {
    expect(t('main:loading.filesIndexed', { count: 1 })).toBe('1 file indexed');
    expect(t('main:loading.filesIndexed', { count: 2 })).toBe('2 files indexed');
    expect(summarizeSkipped([])).toBeUndefined();
    const two = [
      { path: 'a.md', reason: 'x' },
      { path: 'b.md', reason: 'y' },
    ];
    expect(summarizeSkipped(two)?.split('\n')[0]).toBe('2 files skipped:');
  });
});
