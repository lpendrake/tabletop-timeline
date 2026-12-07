// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n, type Locale } from '../../../shared/i18n';
import { installTestLocale } from '../../../shared/i18n/__tests__/pseudo-locale';
import { chooseLanguage, startLanguage } from '../language-data';

// A second locale is injected so a change away from English can be seen.
const DE = 'de' as Locale;
let restoreLocale: () => Promise<void>;

const fsApi = {
  getLanguage: vi.fn(),
  setLanguage: vi.fn(),
};

beforeEach(() => {
  restoreLocale = installTestLocale(DE, { common: { cancel: 'Abbrechen' } });
  fsApi.getLanguage.mockReset().mockResolvedValue('en');
  fsApi.setLanguage.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(window, 'fsApi', { value: fsApi, configurable: true, writable: true });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await restoreLocale();
  document.documentElement.lang = 'en';
});

describe('language data', () => {
  it("The app starts in the saved language and sets the page's lang attribute", async () => {
    fsApi.getLanguage.mockResolvedValue(DE);

    await startLanguage();

    expect(i18n.t('common:cancel')).toBe('Abbrechen');
    expect(document.documentElement.lang).toBe(DE);
  });

  it('Choosing a language saves it and updates the screen at once', async () => {
    await startLanguage();

    await chooseLanguage(DE);

    expect(fsApi.setLanguage).toHaveBeenCalledWith(DE);
    expect(i18n.t('common:cancel')).toBe('Abbrechen');
    expect(document.documentElement.lang).toBe(DE);
  });

  it('When the saved language cannot be read the app starts in English', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fsApi.getLanguage.mockRejectedValue(new Error('no config'));
    document.documentElement.lang = '';

    await expect(startLanguage()).resolves.toBeUndefined();

    expect(i18n.language).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(console.error).toHaveBeenCalled();
  });
});
