import { SelectField } from './controls/select-field';
import { Toggle } from './controls/toggle';
import { TrackEditor } from './components/track-editor/track-editor';
import { RelationshipDefaultsGroup } from './relationship-defaults-group';
import { editActionLabel, kindLabel, TRACK_KIND_OPTIONS } from './domain/track-settings';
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
  const tracks = useTrackSettings({ campaignPath, onDirtyChange });

  return (
    <div className="track-settings">
      <RelationshipDefaultsGroup entityIndex={tracks.entityIndex} defaults={tracks.defaults} />
      <p className="track-settings__intro">
        Track definitions are shared by every campaign in this workspace. Turning a track off only
        hides it from this campaign&apos;s editor menu; its existing directives still show and
        count.
      </p>
      <ul className="track-settings__list">
        {tracks.rows.map((row) => (
          <li key={row.id} className="track-settings__item">
            <div className="track-settings__row">
              <span className="track-settings__name">{row.name}</span>
              <span className="track-settings__kind">{kindLabel(row.kind)}</span>
              {row.builtIn && <span className="track-settings__badge">Built-in</span>}
              <span className="track-settings__spacer" />
              <label className="track-settings__enabled">
                <span>Enabled in this campaign</span>
                <Toggle
                  checked={row.enabled}
                  ariaLabel={`Enabled in this campaign: ${row.name}`}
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
                  {row.builtIn ? 'Edit options' : 'Edit'}
                </button>
              )}
              <button
                type="button"
                className="settings-button"
                aria-label={`Clone ${row.name}`}
                onClick={() => void tracks.clone(row.id)}
              >
                Clone
              </button>
              {row.deletable && (
                <button
                  type="button"
                  className="settings-button settings-button--danger"
                  aria-label={`Delete ${row.name}`}
                  onClick={() => void tracks.remove(row)}
                >
                  Delete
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
          options={TRACK_KIND_OPTIONS}
          onChange={tracks.setNewKind}
          ariaLabel="Kind of new track"
        />
        <button type="button" className="settings-button" onClick={() => void tracks.startNew()}>
          New track
        </button>
      </div>
      {tracks.editorBelowList && <OpenTrackEditor tracks={tracks} />}
    </div>
  );
}
