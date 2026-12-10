import { setI18n, Trans, useTranslation as useTranslationIn } from 'react-i18next';
import { i18n } from '../../shared/i18n';
import { NAMESPACES } from '../../shared/i18n/resources';

setI18n(i18n);

/** `useTranslation` for every namespace, so components write `t('ns:area.key')`. Re-renders when the language changes. */
export function useTranslation() {
  return useTranslationIn(NAMESPACES);
}

export {
  DEFAULT_LOCALE,
  LOCALES,
  i18n,
  isLocale,
  localeName,
  t,
  type Locale,
  type MessageKey,
} from '../../shared/i18n';

export { Trans };
export { intlLocale } from './intl-locale';
