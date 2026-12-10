import { createInstance, type ParseKeys } from 'i18next';
import { NAMESPACES, resources } from './resources.js';

export const DEFAULT_LOCALE = 'en';

export type Locale = keyof typeof resources;
export type MessageKey = ParseKeys<typeof NAMESPACES>;

export const LOCALES = Object.keys(resources) as Locale[];

export const i18n = createInstance();

void i18n.init({
  resources,
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  ns: NAMESPACES,
  defaultNS: 'common',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export const t = i18n.t.bind(i18n);

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function localeName(code: Locale): string {
  return i18n.getFixedT(code, 'common')('languageName');
}
