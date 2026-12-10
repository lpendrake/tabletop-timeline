import type { EventListItem, Session } from '../data/types';
import type { Filter } from './types';
import { filterSummary } from './logic';
import { TagEditor } from './tag-editor';
import { DateEditor } from './date-editor';
import { useTranslation } from '../../i18n';

export interface FilterChipProps {
  filter: Filter;
  isEditing: boolean;
  events: EventListItem[];
  sessions: Session[];
  inGameNow: string;
  entityTagLabelMap?: Map<string, string>;
  onToggle: () => void;
  onPin: () => void;
  onRemove: () => void;
  onEditClick: () => void;
  onUpdate: (f: Filter) => void;
  onDoneEditing: () => void;
}

export function FilterChip({
  filter,
  isEditing,
  events,
  inGameNow,
  entityTagLabelMap,
  onToggle,
  onPin,
  onRemove,
  onEditClick,
  onUpdate,
  onDoneEditing,
}: FilterChipProps) {
  const { t } = useTranslation();
  return (
    <div className={`filter-chip-row${filter.enabled ? '' : ' is-disabled'}`}>
      <input
        type="checkbox"
        checked={filter.enabled}
        title={filter.enabled ? t('events:filter.disable') : t('events:filter.enable')}
        onChange={onToggle}
      />
      <button
        type="button"
        className="filter-chip-summary"
        title={t('common:edit')}
        onClick={onEditClick}
      >
        {filterSummary(filter, entityTagLabelMap)}
      </button>
      <button
        type="button"
        className={`filter-chip-icon filter-chip-pin${filter.pinned ? ' is-active' : ''}`}
        title={filter.pinned ? t('events:filter.unpin') : t('events:filter.pin')}
        onClick={onPin}
      >
        {filter.pinned ? '★' : '☆'}
      </button>
      <button
        type="button"
        className="filter-chip-icon"
        title={t('common:remove')}
        onClick={onRemove}
      >
        ×
      </button>
      {isEditing &&
        (filter.type === 'tag' ? (
          <TagEditor
            filter={filter}
            events={events}
            entityTagLabelMap={entityTagLabelMap}
            onUpdate={onUpdate}
            onDone={onDoneEditing}
          />
        ) : (
          <DateEditor
            filter={filter}
            inGameNow={inGameNow}
            onUpdate={onUpdate}
            onDone={onDoneEditing}
          />
        ))}
    </div>
  );
}
