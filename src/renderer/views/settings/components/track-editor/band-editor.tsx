import { ReorderableList } from '../../controls/reorderable-list';
import { TextField } from '../../controls/text-field';
import type { BandDraft, NumericDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';
import { useTranslation } from '../../../../i18n';

interface Props {
  draft: NumericDraft;
  editor: TrackDraftEditor;
}

export function BandEditor({ draft, editor }: Props) {
  const { t } = useTranslation();
  const { shownErrors: errors } = editor;
  const locked = draft.builtIn;
  return (
    <section className="track-editor__section" aria-label={t('settings:trackEditor.bands')}>
      <h4 className="track-editor__heading">{t('settings:trackEditor.bands')}</h4>
      <p className="track-editor__help">{t('settings:trackEditor.bandsHelp')}</p>
      <ReorderableList<BandDraft>
        items={draft.bands}
        getKey={(band) => band.key}
        itemLabel={(band) => band.label || t('settings:trackEditor.bandFallback')}
        reorderable={false}
        onRemove={locked ? undefined : (index) => editor.removeBand(draft.bands[index].key)}
        onAdd={locked ? undefined : editor.addBand}
        addLabel={t('settings:trackEditor.addBand')}
        renderItem={(band, index) => (
          <div className="track-editor__row">
            <LabelledField
              scope={draft.id}
              path={`band:${band.key}:label`}
              label={t('settings:trackEditor.bandLabel', { number: index + 1 })}
              hideLabel
              error={errors.get(`band:${band.key}:label`)}
            >
              {(binding) => (
                <TextField
                  id={binding.id}
                  value={band.label}
                  onChange={(label) => editor.renameBand(band.key, label)}
                  disabled={locked}
                  ariaInvalid={binding.ariaInvalid}
                  ariaDescribedBy={binding.ariaDescribedBy}
                />
              )}
            </LabelledField>
            <LabelledField
              scope={draft.id}
              path={`band:${band.key}:start`}
              label={t('settings:trackEditor.bandStart', { number: index + 1 })}
              hideLabel
              error={errors.get(`band:${band.key}:start`)}
            >
              {(binding) => (
                <TextField
                  id={binding.id}
                  value={band.start}
                  placeholder={t('settings:trackEditor.bandStartPlaceholder')}
                  onChange={(start) => editor.setBandStart(band.key, start)}
                  disabled={locked}
                  ariaInvalid={binding.ariaInvalid}
                  ariaDescribedBy={binding.ariaDescribedBy}
                />
              )}
            </LabelledField>
          </div>
        )}
      />
    </section>
  );
}
