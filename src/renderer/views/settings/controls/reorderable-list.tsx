import { useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { dropPosition, type DropPosition } from '../../../relationships/domain/view-order';
import { dropIndex, parseDragIndex } from '../domain/list-order';
import { useTranslation } from '../../../i18n';
import './reorderable-list.css';

/** Custom MIME type so drags that do not come from a settings list are ignored. */
const DRAG_MIME = 'application/x-tt-settings-list';

interface Props<T> {
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** Required for the list to be reorderable; a list without it renders no move controls. */
  onMove?: (from: number, to: number) => void;
  onRemove?: (index: number) => void;
  canRemove?: (item: T, index: number) => boolean;
  reorderable: boolean;
  addLabel?: string;
  onAdd?: () => void;
  itemLabel: (item: T) => string;
}

interface Hover {
  index: number;
  position: DropPosition;
}

export function ReorderableList<T>({
  items,
  getKey,
  renderItem,
  onMove,
  onRemove,
  canRemove,
  reorderable,
  addLabel,
  onAdd,
  itemLabel,
}: Props<T>) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<Hover | null>(null);
  const move = reorderable ? onMove : undefined;

  return (
    <div className="reorderable-list">
      {items.map((item, index) => {
        const label = itemLabel(item);
        const indicator = hover?.index === index ? hover.position : null;
        return (
          <div
            key={getKey(item)}
            className={`reorderable-list__row${indicator ? ` reorderable-list__row--drop-${indicator}` : ''}`}
            onDragOver={(e: DragEvent<HTMLDivElement>) => {
              if (!move || !e.dataTransfer.types.includes(DRAG_MIME)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setHover({
                index,
                position: dropPosition(e.clientY, e.currentTarget.getBoundingClientRect()),
              });
            }}
            onDragLeave={(e: DragEvent<HTMLDivElement>) => {
              // dragleave also fires when the pointer moves onto a child of the row.
              if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))
                return;
              setHover(null);
            }}
            onDrop={(e: DragEvent<HTMLDivElement>) => {
              if (!move) return;
              e.preventDefault();
              const position = dropPosition(e.clientY, e.currentTarget.getBoundingClientRect());
              setHover(null);
              const from = parseDragIndex(e.dataTransfer.getData(DRAG_MIME));
              if (from === null || from >= items.length) return;
              const to = dropIndex(from, index, position);
              if (to !== from) move(from, to);
            }}
          >
            {move && (
              <span
                className="reorderable-list__handle"
                draggable
                aria-hidden="true"
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_MIME, String(index));
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => setHover(null)}
              >
                ⠿
              </span>
            )}
            <div className="reorderable-list__item">{renderItem(item, index)}</div>
            {move && (
              <>
                <button
                  type="button"
                  className="reorderable-list__button"
                  aria-label={t('settings:controls.moveUp', { item: label })}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="reorderable-list__button"
                  aria-label={t('settings:controls.moveDown', { item: label })}
                  disabled={index === items.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  ↓
                </button>
              </>
            )}
            {onRemove && (
              <button
                type="button"
                className="reorderable-list__button"
                aria-label={t('settings:controls.remove', { item: label })}
                disabled={canRemove ? !canRemove(item, index) : false}
                onClick={() => onRemove(index)}
              >
                ✕
              </button>
            )}
          </div>
        );
      })}
      {onAdd && addLabel && (
        <button type="button" className="reorderable-list__add" onClick={onAdd}>
          + {addLabel}
        </button>
      )}
    </div>
  );
}
