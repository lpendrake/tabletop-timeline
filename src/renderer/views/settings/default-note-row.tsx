import { useState } from 'react';
import { useTranslation } from '../../i18n';
import { SettingRow } from './controls/setting-row';
import { SearchablePicker } from '../../shared/searchable-picker';
import { notesToPickerOptions } from '../../relationships/domain/entity-picker-options';
import { defaultNoteLabel } from './domain/default-note-label';
import type { EntityIndexEntry } from '../../../types/global';

interface Props {
  /** Which default this row holds; names its label and accessible names. */
  field: 'holder' | 'observer';
  entityIndex: readonly EntityIndexEntry[];
  noteId: string | null;
  /** A picked note's id, or null when cleared. */
  onChange: (id: string | null) => void;
}

/** A setting holding one note: its label (or "None"), with Choose… and Clear. */
export function DefaultNoteRow({ field, entityIndex, noteId, onChange }: Props) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const current = defaultNoteLabel(entityIndex, noteId);
  const label = t(`settings:relationshipDefaults.${field}.label`);
  const pickerAriaLabel = t(`settings:relationshipDefaults.${field}.pickerAriaLabel`);
  const chooseAriaLabel = t(`settings:relationshipDefaults.${field}.chooseAriaLabel`);
  const clearAriaLabel = t(`settings:relationshipDefaults.${field}.clearAriaLabel`);

  const handlePick = (id: string) => {
    setPickerOpen(false);
    onChange(id);
  };

  return (
    <SettingRow label={label}>
      <div className="default-note-row">
        {pickerOpen ? (
          <SearchablePicker
            options={notesToPickerOptions(entityIndex)}
            value={noteId}
            autoFocus
            placeholder={t('settings:relationshipDefaults.searchNotes')}
            onPick={(option) => handlePick(option.id)}
            onCancel={() => setPickerOpen(false)}
            ariaLabel={pickerAriaLabel}
          />
        ) : (
          <>
            <span className="default-note-row__value">
              {current ?? t('settings:relationshipDefaults.none')}
            </span>
            <button
              type="button"
              className="settings-button"
              aria-label={chooseAriaLabel}
              onClick={() => setPickerOpen(true)}
            >
              {t('settings:relationshipDefaults.choose')}
            </button>
            {current && (
              <button
                type="button"
                className="settings-button"
                aria-label={clearAriaLabel}
                onClick={() => onChange(null)}
              >
                {t('settings:relationshipDefaults.clear')}
              </button>
            )}
          </>
        )}
      </div>
    </SettingRow>
  );
}
