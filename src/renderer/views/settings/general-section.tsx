import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import type { ViewType } from '../../components/footer';
import type { Campaign } from '../../../types/global';
import { SettingRow } from './controls/setting-row';
import { SelectField } from './controls/select-field';
import { defaultViewSettingsData } from './default-view-settings-data';
import { resolveDefaultView } from './domain/resolve-default-view';
import { DefaultHolderRow } from './default-holder-row';

interface Props {
  activeCampaign: Campaign | null;
}

const DEFAULT_VIEW_ORDER: ViewType[] = ['timeline', 'notes', 'relationships'];

export function GeneralSection({ activeCampaign }: Props) {
  const { t } = useTranslation();
  const [defaultView, setDefaultView] = useState<string>('timeline');

  useEffect(() => {
    if (!activeCampaign) return;

    let cancelled = false;
    const campaignPath = activeCampaign.path;

    defaultViewSettingsData.getCampaignDefaultView(campaignPath).then((saved) => {
      if (cancelled) return;
      setDefaultView(resolveDefaultView(saved));
    });

    return () => {
      cancelled = true;
    };
  }, [activeCampaign?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleChange = (next: string) => {
    if (activeCampaign) {
      void defaultViewSettingsData.setCampaignDefaultView(activeCampaign.path, next);
    }
    setDefaultView(next);
  };

  return (
    <>
      <SettingRow
        label={t('settings:general.defaultView')}
        description={t('settings:general.defaultViewDescription')}
        htmlFor="general-default-view"
      >
        <SelectField
          id="general-default-view"
          value={defaultView}
          options={DEFAULT_VIEW_ORDER.map((view) => {
            const label = t(`app:views.${view}`);
            return { value: view, label };
          })}
          onChange={handleChange}
        />
      </SettingRow>
      {activeCampaign && <DefaultHolderRow campaignPath={activeCampaign.path} />}
    </>
  );
}
