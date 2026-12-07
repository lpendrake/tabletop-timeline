import { useState } from 'react';
import { SettingRow } from './controls/setting-row';
import { SearchablePicker } from '../../shared/searchable-picker';
import { notesToPickerOptions } from '../../relationships/domain/entity-picker-options';
import { defaultNoteLabel } from './domain/default-note-label';
import type { EntityIndexEntry } from '../../../types/global';

interface Props {
  label: string;
  entityIndex: readonly EntityIndexEntry[];
  noteId: string | null;
  /** A picked note's id, or null when cleared. */
  onChange: (id: string | null) => void;
}

/** A setting holding one note: its label (or "None"), with Choose… and Clear. */
export function DefaultNoteRow({ label, entityIndex, noteId, onChange }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const current = defaultNoteLabel(entityIndex, noteId);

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
            placeholder="Search notes…"
            onPick={(option) => handlePick(option.id)}
            onCancel={() => setPickerOpen(false)}
            ariaLabel={`Default ${label.toLowerCase()}`}
          />
        ) : (
          <>
            <span className="default-note-row__value">{current ?? 'None'}</span>
            <button
              type="button"
              className="settings-button"
              aria-label={`Choose default ${label.toLowerCase()}`}
              onClick={() => setPickerOpen(true)}
            >
              Choose…
            </button>
            {current && (
              <button
                type="button"
                className="settings-button"
                aria-label={`Clear default ${label.toLowerCase()}`}
                onClick={() => onChange(null)}
              >
                Clear
              </button>
            )}
          </>
        )}
      </div>
    </SettingRow>
  );
}
