import { Toggle } from '../../controls/toggle';
import type { NumericDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';
import { NumberField } from './number-field';

interface Props {
  draft: NumericDraft;
  editor: TrackDraftEditor;
}

export function NumericFields({ draft, editor }: Props) {
  const { shownErrors: errors } = editor;
  return (
    <div className="track-editor__numeric">
      <NumberField
        draft={draft}
        path="min"
        label="Min"
        error={errors.get('min')}
        onChange={editor.setMin}
        placeholder="Unbounded"
      />
      <NumberField
        draft={draft}
        path="max"
        label="Max"
        error={errors.get('max')}
        onChange={editor.setMax}
        placeholder="Unbounded"
      />
      <NumberField
        draft={draft}
        path="initial"
        label="Initial"
        error={errors.get('initial')}
        onChange={editor.setInitial}
      />
      <NumberField
        draft={draft}
        path="step"
        label="Step"
        error={errors.get('step')}
        onChange={editor.setStep}
      />
      <LabelledField scope={draft.id} path="showValue" label="Show value" error={undefined}>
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
