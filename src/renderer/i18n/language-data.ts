import { i18n, type Locale } from '../../shared/i18n';

function syncDocumentLanguage(language: string): void {
  document.documentElement.lang = language;
}

/**
 * Applies the saved language, then keeps the page's `lang` attribute in step with every change.
 * If the saved language cannot be loaded the app stays in its current language, so it still starts.
 * Calling it again does not add a second listener.
 */
export async function startLanguage(): Promise<void> {
  try {
    await i18n.changeLanguage(await window.fsApi.getLanguage());
  } catch (error) {
    console.error('Could not apply the saved language; keeping the current one', error);
  }
  syncDocumentLanguage(i18n.language);
  i18n.off('languageChanged', syncDocumentLanguage);
  i18n.on('languageChanged', syncDocumentLanguage);
}

/** Saves the chosen language app-wide, then switches the screen to it. */
export async function chooseLanguage(language: Locale): Promise<void> {
  await window.fsApi.setLanguage(language);
  await i18n.changeLanguage(language);
}
