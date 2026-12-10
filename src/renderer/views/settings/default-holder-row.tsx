import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { SettingRow } from './controls/setting-row';
import { SearchablePicker } from '../../shared/searchable-picker';
import { notesData } from '../../notes/data';
import { relationshipsData } from '../../relationships/data';
import { notesToPickerOptions } from '../../relationships/domain/entity-picker-options';
import { holderLabel } from './domain/holder-options';
import type { EntityIndexEntry } from '../../../types/global';

interface Props {
  campaignPath: string;
}

export function DefaultHolderRow({ campaignPath }: Props) {
  const { t } = useTranslation();
  const [entityIndex, setEntityIndex] = useState<EntityIndexEntry[]>([]);
  const [holderId, setHolderId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    notesData.getEntityIndex(campaignPath).then((index) => {
      if (!cancelled) setEntityIndex(index);
    });
    relationshipsData.getDefaultHolder().then((id) => {
      if (!cancelled) setHolderId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [campaignPath]);

  const label = holderLabel(entityIndex, holderId);

  const handlePick = (id: string) => {
    setHolderId(id);
    setPickerOpen(false);
    void relationshipsData.setDefaultHolder(id);
  };

  const handleClear = () => {
    setHolderId(null);
    void relationshipsData.setDefaultHolder(null);
  };

  return (
    <SettingRow
      label={t('settings:general.defaultHolder')}
      description={t('settings:general.defaultHolderDescription')}
    >
      <div className="default-holder-row">
        {pickerOpen ? (
          <SearchablePicker
            options={notesToPickerOptions(entityIndex)}
            value={holderId}
            autoFocus
            placeholder={t('settings:general.searchNotes')}
            onPick={(option) => handlePick(option.id)}
            onCancel={() => setPickerOpen(false)}
            ariaLabel={t('settings:general.defaultHolderAriaLabel')}
          />
        ) : (
          <>
            <span className="default-holder-row__value">{label ?? t('settings:general.none')}</span>
            <button type="button" className="settings-button" onClick={() => setPickerOpen(true)}>
              {t('settings:general.choose')}
            </button>
            {label && (
              <button type="button" className="settings-button" onClick={handleClear}>
                {t('settings:general.clear')}
              </button>
            )}
          </>
        )}
      </div>
    </SettingRow>
  );
}
