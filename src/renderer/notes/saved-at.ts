import { intlLocale } from '../i18n/intl-locale';

/** The time a note was saved, in the user's regional time format. */
export function formatSavedAt(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { timeStyle: 'medium' }).format(date);
}
