import type { ContextMenuItem } from '../../shared/context-menu';
import { t } from '../../../shared/i18n';

export interface RowMoveHandlers {
  onMoveToTop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

/** The "Move to top / Move up / Move down" items every draggable row's context menu offers. */
export function buildRowMoveMenuItems(
  handlers: RowMoveHandlers,
  isFirst: boolean,
  isLast: boolean,
): ContextMenuItem[] {
  return [
    {
      kind: 'action',
      label: t('relationships:rowMenu.moveToTop'),
      onSelect: handlers.onMoveToTop,
      disabled: isFirst,
    },
    {
      kind: 'action',
      label: t('relationships:rowMenu.moveUp'),
      onSelect: handlers.onMoveUp,
      disabled: isFirst,
    },
    {
      kind: 'action',
      label: t('relationships:rowMenu.moveDown'),
      onSelect: handlers.onMoveDown,
      disabled: isLast,
    },
  ];
}
