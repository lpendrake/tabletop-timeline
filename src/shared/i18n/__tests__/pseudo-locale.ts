import { i18n, DEFAULT_LOCALE } from '../index';
import { NAMESPACES, resources } from '../resources';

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
