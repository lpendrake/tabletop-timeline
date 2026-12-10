import { useTranslation } from '../../i18n';
import './controls/controls.css';
import type { CoreThemeOption } from './domain/theme-options';

interface Props {
  id?: string;
  value: string;
  coreThemes: CoreThemeOption[];
  onChange: (id: string) => void;
  /** When true, renders a leading "Use Default" option above the theme groups. */
  includeUseDefault?: boolean;
}

export function ThemeSelect({ id, value, coreThemes, onChange, includeUseDefault }: Props) {
  const { t } = useTranslation();
  return (
    <select
      id={id}
      className="settings-select"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {includeUseDefault && <option value="">{t('settings:theme.useDefault')}</option>}
      <optgroup label={t('settings:theme.groupCore')}>
        {coreThemes.map((theme) => (
          <option key={theme.id} value={theme.id}>
            {theme.name}
          </option>
        ))}
      </optgroup>
      <optgroup label={t('settings:theme.groupCustom')}>
        <option disabled value="">
          {t('settings:theme.customComingSoon')}
        </option>
      </optgroup>
    </select>
  );
}
