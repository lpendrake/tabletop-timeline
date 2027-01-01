import type { RungSpec } from '../../../../../shared/relationships';
import { ReorderableList } from '../../controls/reorderable-list';
import { SelectField } from '../../controls/select-field';
import { TextField } from '../../controls/text-field';
import type { OrdinalDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';
import { useTranslation } from '../../../../i18n';

interface Props {
  draft: OrdinalDraft;
  editor: TrackDraftEditor;
}

export function RungEditor({ draft, editor }: Props) {
  const { t } = useTranslation();
  const { shownErrors: errors } = editor;
  const locked = draft.builtIn;
  return (
    <section className="track-editor__section" aria-label={t('settings:trackEditor.rungs')}>
      <h4 className="track-editor__heading">{t('settings:trackEditor.rungs')}</h4>
      <ReorderableList<RungSpec>
        items={draft.rungs}
        getKey={(rung) => rung.key}
        itemLabel={(rung) => rung.label || t('settings:trackEditor.rungFallback')}
        reorderable={!locked}
        onMove={locked ? undefined : editor.moveRung}
        onRemove={locked ? undefined : (index) => editor.removeRung(draft.rungs[index].key)}
        onAdd={locked ? undefined : editor.addRung}
        addLabel={t('settings:trackEditor.addRung')}
        renderItem={(rung, index) => (
          <LabelledField
            scope={draft.id}
            path={`rung:${rung.key}`}
            label={t('settings:trackEditor.rungName', { number: index + 1 })}
            hideLabel
            error={errors.get(`rung:${rung.key}`)}
          >
            {(binding) => (
              <TextField
                id={binding.id}
                value={rung.label}
                onChange={(label) => editor.renameRung(rung.key, label)}
                disabled={locked}
                ariaInvalid={binding.ariaInvalid}
                ariaDescribedBy={binding.ariaDescribedBy}
              />
            )}
          </LabelledField>
        )}
      />
      {errors.has('rungs') && <p className="track-editor__error">{errors.get('rungs')}</p>}
      <p className="track-editor__help">{t('settings:trackEditor.rungsHelp')}</p>
      <LabelledField
        scope={draft.id}
        path="initial"
        label={t('settings:trackEditor.startsAt')}
        error={errors.get('initial')}
      >
        {(binding) => (
          <SelectField
            id={binding.id}
            value={draft.initial}
            options={draft.rungs.map((rung) => ({
              value: rung.key,
              label: rung.label || rung.key,
            }))}
            onChange={editor.setInitial}
            disabled={locked}
            ariaInvalid={binding.ariaInvalid}
            ariaDescribedBy={binding.ariaDescribedBy}
          />
        )}
      </LabelledField>
    </section>
  );
}
