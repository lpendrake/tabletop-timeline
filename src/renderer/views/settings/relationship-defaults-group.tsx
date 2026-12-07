import { useState } from 'react';
import type { RelationshipDefaults } from '../../../shared/relationships';
import type { EntityIndexEntry } from '../../../types/global';
import { relationshipsData } from '../../relationships/data';
import { SettingRow } from './controls/setting-row';
import { TextField } from './controls/text-field';
import { DefaultNoteRow } from './default-note-row';

interface Props {
  entityIndex: readonly EntityIndexEntry[];
  defaults: RelationshipDefaults;
}

const VALUE_FIELD_ID = 'relationship-default-value';
const HEADING_ID = 'relationship-defaults-heading';

/** This campaign's defaults for new directives: holder, observer and value. */
export function RelationshipDefaultsGroup({ entityIndex, defaults }: Props) {
  // What's typed, saved on blur or Enter; null until edited, showing the stored value.
  const [valueDraft, setValueDraft] = useState<string | null>(null);

  const saveValue = () => {
    if (valueDraft !== null) void relationshipsData.setDefault('value', valueDraft);
  };

  return (
    <section className="track-settings__defaults" aria-labelledby={HEADING_ID}>
      <h4 id={HEADING_ID} className="track-settings__defaults-title">
        Defaults for new directives
      </h4>
      <p className="track-settings__intro">
        New directives start with these filled in. You can still change them.
      </p>
      <DefaultNoteRow
        label="Holder"
        entityIndex={entityIndex}
        noteId={defaults.holder}
        onChange={(id) => void relationshipsData.setDefault('holder', id)}
      />
      <DefaultNoteRow
        label="Observer"
        entityIndex={entityIndex}
        noteId={defaults.observer}
        onChange={(id) => void relationshipsData.setDefault('observer', id)}
      />
      <SettingRow label="Value" htmlFor={VALUE_FIELD_ID}>
        <TextField
          id={VALUE_FIELD_ID}
          value={valueDraft ?? defaults.value ?? ''}
          placeholder="e.g. 1"
          onChange={setValueDraft}
          onCommit={saveValue}
        />
      </SettingRow>
    </section>
  );
}
