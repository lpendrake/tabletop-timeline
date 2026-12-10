import { LOCALES, isLocale, localeName } from '../../../shared/i18n';
import { chooseLanguage } from '../../i18n/language-data';
import { i18n, useTranslation } from '../../i18n';
import '../settings/controls/controls.css';

/** Lists every available locale by its own name and applies the choice at once. */
export function LanguagePicker() {
  const { t } = useTranslation();

  return (
    <select
      className="settings-select"
      aria-label={t('campaigns:languagePicker.label')}
      value={i18n.language}
      onChange={(e) => {
        if (!isLocale(e.target.value)) return;
        chooseLanguage(e.target.value).catch((error: unknown) => {
          console.error('Could not change the language', error);
        });
      }}
    >
      {LOCALES.map((code) => (
        <option key={code} value={code}>
          {localeName(code)}
        </option>
      ))}
    </select>
  );
}
