import type { RungSpec } from '../../../../../shared/relationships';
import { ReorderableList } from '../../controls/reorderable-list';
import { SelectField } from '../../controls/select-field';
import { TextField } from '../../controls/text-field';
import type { OrdinalDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';

interface Props {
  draft: OrdinalDraft;
  editor: TrackDraftEditor;
}

export function RungEditor({ draft, editor }: Props) {
  const { shownErrors: errors } = editor;
  const locked = draft.builtIn;
  return (
    <section className="track-editor__section" aria-label="Rungs">
      <h4 className="track-editor__heading">Rungs</h4>
      <ReorderableList<RungSpec>
        items={draft.rungs}
        getKey={(rung) => rung.key}
        itemLabel={(rung) => rung.label || 'rung'}
        reorderable={!locked}
        onMove={locked ? undefined : editor.moveRung}
        onRemove={locked ? undefined : (index) => editor.removeRung(draft.rungs[index].key)}
        onAdd={locked ? undefined : editor.addRung}
        addLabel="Add rung"
        renderItem={(rung, index) => (
          <LabelledField
            scope={draft.id}
            path={`rung:${rung.key}`}
            label={`Rung ${index + 1} name`}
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
      <p className="track-editor__help">
        Reordering rungs changes where existing shifts land: a shift still moves the same number of
        steps.
      </p>
      <LabelledField
        scope={draft.id}
        path="initial"
        label="Starts at"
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
