import type { OptionSpec } from '../../../../../shared/relationships';
import { ReorderableList } from '../../controls/reorderable-list';
import { TextField } from '../../controls/text-field';
import { Toggle } from '../../controls/toggle';
import { isOptionLocked, type CategoricalDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';

interface Props {
  draft: CategoricalDraft;
  editor: TrackDraftEditor;
}

export function OptionEditor({ draft, editor }: Props) {
  const { shownErrors: errors } = editor;
  return (
    <section className="track-editor__section" aria-label="Options">
      <h4 className="track-editor__heading">Options</h4>
      <ReorderableList<OptionSpec>
        items={draft.options}
        getKey={(option) => option.key}
        itemLabel={(option) => option.label || 'option'}
        reorderable={false}
        onRemove={(index) => editor.removeOption(draft.options[index].key)}
        canRemove={(option) => !isOptionLocked(draft, option.key)}
        onAdd={editor.addOption}
        addLabel="Add option"
        renderItem={(option, index) => (
          <div className="track-editor__row">
            <LabelledField
              scope={draft.id}
              path={`option:${option.key}`}
              label={`Option ${index + 1} label`}
              hideLabel
              error={errors.get(`option:${option.key}`)}
            >
              {(binding) => (
                <TextField
                  id={binding.id}
                  value={option.label}
                  onChange={(label) => editor.renameOption(option.key, label)}
                  disabled={isOptionLocked(draft, option.key)}
                  ariaInvalid={binding.ariaInvalid}
                  ariaDescribedBy={binding.ariaDescribedBy}
                />
              )}
            </LabelledField>
            <LabelledField
              scope={draft.id}
              path={`option:${option.key}:mutual`}
              label={`Option ${index + 1} mutual`}
              hideLabel
              error={undefined}
            >
              {(binding) => (
                <span className="track-editor__mutual">
                  <Toggle
                    id={binding.id}
                    checked={option.mutual}
                    onChange={() => editor.toggleOptionMutual(option.key)}
                    disabled={isOptionLocked(draft, option.key)}
                  />
                  Mutual
                </span>
              )}
            </LabelledField>
          </div>
        )}
      />
    </section>
  );
}
