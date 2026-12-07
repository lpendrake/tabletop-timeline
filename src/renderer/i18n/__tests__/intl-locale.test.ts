// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { i18n } from '../../../shared/i18n';
import { intlLocale } from '../intl-locale';

function setNavigatorLanguages(languages: string[]) {
  Object.defineProperty(navigator, 'languages', { configurable: true, get: () => languages });
}

describe('intlLocale', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('intlLocale keeps the OS region for the UI language, else uses the UI language', () => {
    setNavigatorLanguages(['fr-FR', 'en-GB', 'en-US']);
    expect(intlLocale()).toBe('en-GB');
    setNavigatorLanguages(['fr-FR']);
    expect(intlLocale()).toBe('en');
  });
});
