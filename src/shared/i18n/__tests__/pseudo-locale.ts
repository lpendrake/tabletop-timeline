import { i18n, DEFAULT_LOCALE, LOCALES, type Locale } from '../index.js';
import { NAMESPACES, resources } from '../resources.js';

export const PSEUDO = 'en-x-pseudo';

type Messages = { [key: string]: string | Messages };

function wrap(messages: Messages): Messages {
  const wrapped: Messages = {};
  for (const [key, value] of Object.entries(messages)) {
    wrapped[key] = typeof value === 'string' ? `⟦${value}⟧` : wrap(value);
  }
  return wrapped;
}

/** Adds a locale where every English message is wrapped as ⟦message⟧ and switches to it. Returns a restore function; call it in `afterEach`. */
export async function installPseudoLocale(): Promise<() => Promise<void>> {
  for (const ns of NAMESPACES) {
    i18n.addResourceBundle(PSEUDO, ns, wrap(resources.en[ns] as Messages), true, true);
  }
  await i18n.changeLanguage(PSEUDO);
  return async () => {
    await i18n.changeLanguage(DEFAULT_LOCALE);
  };
}

/**
 * Registers a second locale with the given messages per namespace, e.g. `{ common: { cancel: 'Abbrechen' } }`,
 * so a change away from English can be seen. Returns a restore function; call it in `afterEach`.
 */
export function installTestLocale(
  code: string,
  bundles: Record<string, Messages>,
): () => Promise<void> {
  LOCALES.push(code as Locale);
  for (const [ns, messages] of Object.entries(bundles)) {
    i18n.addResourceBundle(code, ns, messages);
  }
  return async () => {
    LOCALES.splice(LOCALES.indexOf(code as Locale), 1);
    delete i18n.store.data[code];
    await i18n.changeLanguage(DEFAULT_LOCALE);
  };
}
