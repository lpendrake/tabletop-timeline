import { SelectField } from './controls/select-field';
import { Toggle } from './controls/toggle';
import { TrackEditor } from './components/track-editor/track-editor';
import { RelationshipDefaultsGroup } from './relationship-defaults-group';
import { editActionLabel, kindLabel, trackKindOptions } from './domain/track-settings';
import { useTranslation } from '../../i18n';
import { useTrackSettings } from './use-track-settings';
import './relationship-tracks-section.css';

interface Props {
  campaignPath: string;
  onDirtyChange: (dirty: boolean) => void;
}

type TrackSettings = ReturnType<typeof useTrackSettings>;

/** Id of the region holding a track's open editor, for its Edit button's `aria-controls`. */
const editorRegionId = (trackId: string) => `track-editor-${trackId}`;

function OpenTrackEditor({ tracks }: { tracks: TrackSettings }) {
  const { editing } = tracks;
  if (!editing) return null;
  return (
    <div id={editorRegionId(editing.draft.id)} className="track-settings__editor">
      <TrackEditor
        key={`${editing.draft.id}-${editing.version}`}
        draft={editing.draft}
        library={tracks.library}
        sample={tracks.sample}
        entityLabels={tracks.entityLabels}
        onSave={tracks.save}
        onCancel={() => void tracks.closeEditor()}
        onDirtyChange={tracks.handleDirtyChange}
      />
    </div>
  );
}

export function RelationshipTracksSection({ campaignPath, onDirtyChange }: Props) {
  const { t } = useTranslation();
  const tracks = useTrackSettings({ campaignPath, onDirtyChange });

  return (
    <div className="track-settings">
      <RelationshipDefaultsGroup entityIndex={tracks.entityIndex} defaults={tracks.defaults} />
      <p className="track-settings__intro">{t('settings:tracks.intro')}</p>
      <ul className="track-settings__list">
        {tracks.rows.map((row) => (
          <li key={row.id} className="track-settings__item">
            <div className="track-settings__row">
              <span className="track-settings__name">{row.name}</span>
              <span className="track-settings__kind">{kindLabel(row.kind)}</span>
              {row.builtIn && (
                <span className="track-settings__badge">{t('settings:tracks.builtIn')}</span>
              )}
              <span className="track-settings__spacer" />
              <label className="track-settings__enabled">
                <span>{t('settings:tracks.enabled')}</span>
                <Toggle
                  checked={row.enabled}
                  ariaLabel={t('settings:tracks.enabledAriaLabel', { name: row.name })}
                  onChange={(enabled) => void tracks.setEnabled(row.id, enabled)}
                />
              </label>
              {row.editable && (
                <button
                  type="button"
                  className="settings-button"
                  aria-label={editActionLabel(row)}
                  aria-expanded={tracks.editorRowId === row.id}
                  aria-controls={editorRegionId(row.id)}
                  onClick={() => void tracks.toggleEditor(row.id)}
                >
                  {row.builtIn ? t('settings:tracks.editOptions') : t('common:edit')}
                </button>
              )}
              <button
                type="button"
                className="settings-button"
                aria-label={t('settings:tracks.cloneAriaLabel', { name: row.name })}
                onClick={() => void tracks.clone(row.id)}
              >
                {t('settings:tracks.clone')}
              </button>
              {row.deletable && (
                <button
                  type="button"
                  className="settings-button settings-button--danger"
                  aria-label={t('settings:tracks.deleteAriaLabel', { name: row.name })}
                  onClick={() => void tracks.remove(row)}
                >
                  {t('common:delete')}
                </button>
              )}
            </div>
            {tracks.editorRowId === row.id && <OpenTrackEditor tracks={tracks} />}
          </li>
        ))}
      </ul>
      <div className="track-settings__new">
        <SelectField
          value={tracks.newKind}
          options={trackKindOptions()}
          onChange={tracks.setNewKind}
          ariaLabel={t('settings:tracks.newKind')}
        />
        <button type="button" className="settings-button" onClick={() => void tracks.startNew()}>
          {t('settings:tracks.newTrack')}
        </button>
      </div>
      {tracks.editorBelowList && <OpenTrackEditor tracks={tracks} />}
    </div>
  );
}
