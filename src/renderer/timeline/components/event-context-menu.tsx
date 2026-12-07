import type { EventListItem } from '../data/types';
import { useTranslation } from '../../i18n';
import { ContextMenu } from '../../shared/context-menu';
import type { ContextMenuItem } from '../../shared/context-menu';
import '../../shared/context-menu/context-menu.css';

interface Props {
  item: EventListItem;
  x: number;
  y: number;
  onClose(): void;
  onEdit(filename: string): void;
  onDelete(item: EventListItem): void;
  onEditTagLabel(entityId: string): void;
  onEditLinkLabel(entityId: string): void;
  onOpenInExplorer(item: EventListItem): void;
  onCopyLink(item: EventListItem): void;
}

export function EventContextMenu({
  item,
  x,
  y,
  onClose,
  onEdit,
  onDelete,
  onEditTagLabel,
  onEditLinkLabel,
  onOpenInExplorer,
  onCopyLink,
}: Props) {
  const { t } = useTranslation();
  const items: ContextMenuItem[] = [
    { kind: 'action', label: t('common:edit'), onSelect: () => onEdit(item.filename) },
    {
      kind: 'action',
      label: t('common:delete'),
      onSelect: () => onDelete(item),
      variant: 'danger',
    },
    { kind: 'separator' },
    {
      kind: 'action',
      label: t('timeline:contextMenu.editTagLabel'),
      onSelect: () => {
        if (item.id) onEditTagLabel(item.id);
      },
    },
    {
      kind: 'action',
      label: t('timeline:contextMenu.editLinkLabel'),
      onSelect: () => {
        if (item.id) onEditLinkLabel(item.id);
      },
    },
    { kind: 'separator' },
    {
      kind: 'action',
      label: t('timeline:contextMenu.openInExplorer'),
      onSelect: () => onOpenInExplorer(item),
    },
    { kind: 'action', label: t('timeline:contextMenu.copyLink'), onSelect: () => onCopyLink(item) },
  ];

  return <ContextMenu items={items} x={x} y={y} onClose={onClose} />;
}
