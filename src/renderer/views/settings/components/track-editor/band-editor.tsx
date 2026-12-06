import { ReorderableList } from '../../controls/reorderable-list';
import { TextField } from '../../controls/text-field';
import type { BandDraft, NumericDraft } from '../../domain/track-draft';
import type { TrackDraftEditor } from '../../use-track-draft';
import { LabelledField } from './labelled-field';

interface Props {
  draft: NumericDraft;
  editor: TrackDraftEditor;
}

export function BandEditor({ draft, editor }: Props) {
  const { shownErrors: errors } = editor;
  const locked = draft.builtIn;
  return (
    <section className="track-editor__section" aria-label="Bands">
      <h4 className="track-editor__heading">Bands</h4>
      <p className="track-editor__help">
        Each band runs from its start up to the next band&apos;s start.
      </p>
      <ReorderableList<BandDraft>
        items={draft.bands}
        getKey={(band) => band.key}
        itemLabel={(band) => band.label || 'band'}
        reorderable={false}
        onRemove={locked ? undefined : (index) => editor.removeBand(draft.bands[index].key)}
        onAdd={locked ? undefined : editor.addBand}
        addLabel="Add band"
        renderItem={(band, index) => (
          <div className="track-editor__row">
            <LabelledField
              scope={draft.id}
              path={`band:${band.key}:label`}
              label={`Band ${index + 1} label`}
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
              label={`Band ${index + 1} start`}
              hideLabel
              error={errors.get(`band:${band.key}:start`)}
            >
              {(binding) => (
                <TextField
                  id={binding.id}
                  value={band.start}
                  placeholder="Start"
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
