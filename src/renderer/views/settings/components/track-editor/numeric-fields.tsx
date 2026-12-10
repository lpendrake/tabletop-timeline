import { Toggle } from '../../controls/toggle';
import type { NumericDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';
import { NumberField } from './number-field';
import { useTranslation } from '../../../../i18n';

interface Props {
  draft: NumericDraft;
  editor: TrackDraftEditor;
}

export function NumericFields({ draft, editor }: Props) {
  const { t } = useTranslation();
  const { shownErrors: errors } = editor;
  return (
    <div className="track-editor__numeric">
      <NumberField
        draft={draft}
        path="min"
        label={t('settings:trackEditor.min')}
        error={errors.get('min')}
        onChange={editor.setMin}
        placeholder={t('settings:trackEditor.unbounded')}
      />
      <NumberField
        draft={draft}
        path="max"
        label={t('settings:trackEditor.max')}
        error={errors.get('max')}
        onChange={editor.setMax}
        placeholder={t('settings:trackEditor.unbounded')}
      />
      <NumberField
        draft={draft}
        path="initial"
        label={t('settings:trackEditor.initial')}
        error={errors.get('initial')}
        onChange={editor.setInitial}
      />
      <NumberField
        draft={draft}
        path="step"
        label={t('settings:trackEditor.step')}
        error={errors.get('step')}
        onChange={editor.setStep}
      />
      <LabelledField
        scope={draft.id}
        path="showValue"
        label={t('settings:trackEditor.showValue')}
        error={undefined}
      >
        {(binding) => (
          <Toggle
            id={binding.id}
            checked={draft.showValue}
            onChange={editor.setShowValue}
            disabled={draft.builtIn}
          />
        )}
      </LabelledField>
    </div>
  );
}
