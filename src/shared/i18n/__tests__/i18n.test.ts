import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALES, i18n, isLocale, localeName, t, type MessageKey } from '../index';
import { PSEUDO, installPseudoLocale } from './pseudo-locale';

describe('i18n', () => {
  afterEach(async () => {
    await i18n.changeLanguage(DEFAULT_LOCALE);
  });

  it('A message missing from the selected locale shows the English text', async () => {
    i18n.addResourceBundle('fr', 'common', { cancel: 'Annuler' });
    try {
      await i18n.changeLanguage('fr');
      expect(t('common:cancel')).toBe('Annuler');
      expect(t('common:save')).toBe('Save');
    } finally {
      await i18n.changeLanguage(DEFAULT_LOCALE);
      // removeResourceBundle would also drop the namespace from i18n.options.ns.
      delete (i18n.store.data as Record<string, unknown>).fr;
    }
  });

  it('Each available locale is listed by its own name', () => {
    expect(LOCALES).toContain('en');
    expect(localeName('en')).toBe('English');
    for (const code of LOCALES) expect(localeName(code)).not.toBe('languageName');
  });

  it("Saved values that aren't an available locale are rejected", () => {
    expect(isLocale('en')).toBe(true);
    expect(isLocale('xx')).toBe(false);
    expect(isLocale('constructor')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('An unknown message key fails the type check', () => {
    // @ts-expect-error -- 'nope' is not a key in the common namespace
    expect(t('common:nope')).toBe('nope');
  });

  it('Message keys are namespace-prefixed and checked by the type system', () => {
    const k: MessageKey = 'common:cancel';
    const ordinal: MessageKey = 'dates:ordinal';
    // @ts-expect-error -- 'common:nope' is not a message key
    const bad: MessageKey = 'common:nope';
    expect(t(k)).toBe('Cancel');
    expect(ordinal).toBe('dates:ordinal');
    expect(bad).toBe('common:nope');
  });

  it('The pseudo-locale wraps every message and keeps placeholders and plurals working', async () => {
    const restore = await installPseudoLocale();
    try {
      expect(i18n.language).toBe(PSEUDO);
      expect(t('common:cancel')).toBe('⟦Cancel⟧');
      expect(t('dates:ordinal', { count: 22, ordinal: true })).toBe('⟦22nd⟧');
      expect(t('dates:ordinal', { count: 1, ordinal: true })).toBe('⟦1st⟧');
      expect(t('dates:ordinal', { count: 13, ordinal: true })).toBe('⟦13th⟧');
    } finally {
      await restore();
    }
  });

  it("In-game ordinals follow the locale's ordinal plural rules (1st, 2nd, 3rd, 11th, 12th, 13th, 21st, 22nd)", () => {
    const expected: [number, string][] = [
      [1, '1st'],
      [2, '2nd'],
      [3, '3rd'],
      [4, '4th'],
      [11, '11th'],
      [12, '12th'],
      [13, '13th'],
      [21, '21st'],
      [22, '22nd'],
      [23, '23rd'],
      [101, '101st'],
      [111, '111th'],
    ];
    for (const [count, text] of expected) {
      expect(t('dates:ordinal', { count, ordinal: true })).toBe(text);
    }
  });
});
