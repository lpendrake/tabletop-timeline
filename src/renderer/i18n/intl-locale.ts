import { i18n } from '../../shared/i18n';

/** The OS locale to use for `Intl.*`: the first entry of `navigator.languages` in the UI language, else the UI language. */
export function intlLocale(): string {
  const uiLanguage = i18n.language;
  const base = uiLanguage.split('-')[0];
  const match = navigator.languages.find((tag) => tag.split('-')[0] === base);
  return match ?? uiLanguage;
}
