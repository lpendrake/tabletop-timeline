import { DEFAULT_LOCALE, isLocale, type Locale } from '../../shared/i18n/index.js';
import { getSettings, saveSettings } from './app-config.js';

/** Reads the app-wide language from userData/config.json; anything missing or unavailable is the default. */
export function readLanguage(): Locale {
  const language = getSettings().language;
  return isLocale(language) ? language : DEFAULT_LOCALE;
}

/** Saves the app-wide language, keeping the other settings. */
export function saveLanguage(language: Locale): void {
  saveSettings({ ...getSettings(), language });
}
