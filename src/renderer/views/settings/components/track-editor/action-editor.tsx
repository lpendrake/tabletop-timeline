import type { ActionSpec, TrackLibrary } from '../../../../../shared/relationships';
import { SelectField } from '../../controls/select-field';
import { TextField } from '../../controls/text-field';
import { actionKindOptions, isActionKindLocked, type TrackDraft } from '../../domain/track-draft';
import { templateHelp, type PreviewSample } from '../../domain/track-preview';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';
import { TemplatePreview } from './template-preview';
import { useTranslation } from '../../../../i18n';

interface Props {
  draft: TrackDraft;
  action: ActionSpec;
  index: number;
  editor: TrackDraftEditor;
  library: TrackLibrary;
  sample: PreviewSample;
  entityLabels: Map<string, string>;
}

export function ActionEditor({
  draft,
  action,
  index,
  editor,
  library,
  sample,
  entityLabels,
}: Props) {
  const { t } = useTranslation();
  const { shownErrors: errors } = editor;
  const labelPath = `action:${action.key}:label`;
  const kindPath = `action:${action.key}:kind`;
  const templatePath = `action:${action.key}:template`;
  const number = index + 1;
  return (
    <div className="track-editor__action">
      <LabelledField
        scope={draft.id}
        path={labelPath}
        label={t('settings:trackEditor.actionLabel', { number })}
        error={errors.get(labelPath)}
      >
        {(binding) => (
          <TextField
            id={binding.id}
            value={action.label}
            onChange={(label) => editor.relabelAction(action.key, label)}
            disabled={draft.builtIn}
            ariaInvalid={binding.ariaInvalid}
            ariaDescribedBy={binding.ariaDescribedBy}
          />
        )}
      </LabelledField>
      <LabelledField
        scope={draft.id}
        path={kindPath}
        label={t('settings:trackEditor.actionKind', { number })}
        error={errors.get(kindPath)}
      >
        {(binding) => (
          <SelectField
            id={binding.id}
            value={action.kind}
            options={actionKindOptions(draft.kind)}
            onChange={(kind) => editor.setActionKind(action.key, kind)}
            disabled={draft.builtIn || isActionKindLocked(draft, action.key)}
            ariaInvalid={binding.ariaInvalid}
            ariaDescribedBy={binding.ariaDescribedBy}
          />
        )}
      </LabelledField>
      <LabelledField
        scope={draft.id}
        path={templatePath}
        label={t('settings:trackEditor.actionTemplate', { number })}
        error={errors.get(templatePath)}
      >
        {(binding) => (
          <TextField
            id={binding.id}
            value={action.template}
            onChange={(template) => editor.setActionTemplate(action.key, template)}
            disabled={draft.builtIn}
            ariaInvalid={binding.ariaInvalid}
            ariaDescribedBy={binding.ariaDescribedBy}
          />
        )}
      </LabelledField>
      <p className="track-editor__help">{templateHelp(action.kind, draft.kind)}</p>
      <TemplatePreview
        draft={draft}
        actionKey={action.key}
        library={library}
        sample={sample}
        entityLabels={entityLabels}
        templateError={errors.get(templatePath)}
      />
    </div>
  );
}
