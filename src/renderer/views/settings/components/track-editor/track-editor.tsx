import { useMemo } from 'react';
import type {
  ActionSpec,
  SpecError,
  TrackLibrary,
  TrackSpec,
} from '../../../../../shared/relationships';
import { ReorderableList } from '../../controls/reorderable-list';
import { TextField } from '../../controls/text-field';
import type { TrackDraft } from '../../domain/track-draft';
import { resolvePreviewSample, type PreviewSample } from '../../domain/track-preview';
import { useTrackDraft } from '../../use-track-draft';
import { useTranslation } from '../../../../i18n';
import '../../controls/controls.css';
import './track-editor.css';
import { ActionEditor } from './action-editor';
import { BandEditor } from './band-editor';
import { LabelledField } from './labelled-field';
import { NumericFields } from './numeric-fields';
import { OptionEditor } from './option-editor';
import { RungEditor } from './rung-editor';

interface Props {
  /**
   * The track as it is when editing starts. The editor reads it once: the host must key the editor
   * by track id and remount it after a successful save so the saved track's draft (no longer new,
   * with its keys locked) replaces this one.
   */
  draft: TrackDraft;
  library: TrackLibrary;
  /** Notes used as the example holder and observer in previews; null when the campaign has none. */
  sample: PreviewSample | null;
  /** Note id to display label, so the sample notes show their names in previews. */
  entityLabels: Map<string, string>;
  /** Resolves to the errors that stopped the save, or null once it succeeded. */
  onSave: (spec: TrackSpec) => Promise<SpecError[] | null>;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function TrackEditor({
  draft: initial,
  library,
  sample,
  entityLabels,
  onSave,
  onCancel,
  onDirtyChange,
}: Props) {
  const { t } = useTranslation();
  const editor = useTrackDraft({ initial, onSave, onDirtyChange });
  const preview = useMemo(() => resolvePreviewSample(sample, entityLabels), [sample, entityLabels]);
  const { draft, shownErrors: errors } = editor;
  const actionsLocked = draft.builtIn;
  return (
    // A fieldset so every field is disabled while a save is in flight.
    <fieldset className="track-editor" disabled={editor.saving}>
      <p className="track-editor__note">{t('settings:trackEditor.note')}</p>
      <LabelledField
        scope={draft.id}
        path="name"
        label={t('settings:trackEditor.name')}
        error={errors.get('name')}
      >
        {(binding) => (
          <TextField
            id={binding.id}
            value={draft.name}
            onChange={editor.setName}
            disabled={draft.builtIn}
            ariaInvalid={binding.ariaInvalid}
            ariaDescribedBy={binding.ariaDescribedBy}
          />
        )}
      </LabelledField>
      {draft.kind === 'numeric' && (
        <>
          <NumericFields draft={draft} editor={editor} />
          <BandEditor draft={draft} editor={editor} />
        </>
      )}
      {draft.kind === 'ordinal' && <RungEditor draft={draft} editor={editor} />}
      {draft.kind === 'categorical' && <OptionEditor draft={draft} editor={editor} />}
      <section className="track-editor__section" aria-label={t('settings:trackEditor.actions')}>
        <h4 className="track-editor__heading">{t('settings:trackEditor.actions')}</h4>
        <ReorderableList<ActionSpec>
          items={draft.actions}
          getKey={(action) => action.key}
          itemLabel={(action) => action.label || t('settings:trackEditor.actionFallback')}
          reorderable={!actionsLocked}
          onMove={editor.moveAction}
          onRemove={
            actionsLocked ? undefined : (index) => editor.removeAction(draft.actions[index].key)
          }
          onAdd={actionsLocked ? undefined : editor.addAction}
          addLabel={t('settings:trackEditor.addAction')}
          renderItem={(action, index) => (
            <ActionEditor
              draft={draft}
              action={action}
              index={index}
              editor={editor}
              library={library}
              sample={preview.sample}
              entityLabels={preview.labels}
            />
          )}
        />
        {errors.has('actions') && <p className="track-editor__error">{errors.get('actions')}</p>}
      </section>
      {errors.has('track') && (
        <p role="status" className="track-editor__error">
          {errors.get('track')}
        </p>
      )}
      <div className="track-editor__buttons">
        <button
          type="button"
          className="settings-button"
          disabled={editor.errors.size > 0 || editor.saving}
          onClick={() => void editor.save()}
        >
          {t('common:save')}
        </button>
        <button type="button" className="settings-button" onClick={onCancel}>
          {t('common:cancel')}
        </button>
      </div>
    </fieldset>
  );
}
