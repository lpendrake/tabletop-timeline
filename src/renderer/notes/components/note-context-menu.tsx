import { useTranslation } from '../../i18n';
import { ContextMenu } from '../../shared/context-menu';
import type { ContextMenuItem } from '../../shared/context-menu';
import type { FileKind } from '../types';
import '../../shared/context-menu/context-menu.css';

export type ContextMenuTarget =
  | {
      kind: 'file';
      folder: string;
      path: string;
      id?: string;
      fileKind?: FileKind;
      x: number;
      y: number;
    }
  | { kind: 'dir'; folder: string; path: string; x: number; y: number }
  | { kind: 'topfolder'; folder: string; x: number; y: number };

interface Props {
  target: ContextMenuTarget;
  onClose(): void;
  onNewFile(folder: string, subdir?: string): void;
  onNewFolder(folder: string, subdir?: string): void;
  onRename(folder: string, path: string): void;
  onDelete(folder: string, path: string | undefined, kind: ContextMenuTarget['kind']): void;
  onEditTagLabel?(folder: string, path: string): void;
  onEditLinkLabel?(folder: string, path: string): void;
  onOpenInExplorer(folder: string, path: string): void;
  onCopyLink(target: ContextMenuTarget): void;
}

export function NoteContextMenu({
  target,
  onClose,
  onNewFile,
  onNewFolder,
  onRename,
  onDelete,
  onEditTagLabel,
  onEditLinkLabel,
  onOpenInExplorer,
  onCopyLink,
}: Props) {
  const { t } = useTranslation();
  const path = target.kind !== 'topfolder' ? target.path : undefined;
  const parentDir = target.kind === 'dir' ? target.path : undefined;

  const items: ContextMenuItem[] = [];

  if (target.kind !== 'file') {
    items.push(
      {
        kind: 'action',
        label: t('notes:contextMenu.newNote'),
        onSelect: () => onNewFile(target.folder, parentDir),
      },
      {
        kind: 'action',
        label: t('notes:contextMenu.newFolder'),
        onSelect: () => onNewFolder(target.folder, parentDir),
      },
      { kind: 'separator' },
    );
  }

  items.push({
    kind: 'action',
    label: t('notes:contextMenu.rename'),
    onSelect: () => onRename(target.folder, path ?? ''),
  });

  items.push({
    kind: 'action',
    label:
      target.kind === 'topfolder'
        ? t('notes:contextMenu.deleteFolder')
        : t('notes:contextMenu.delete'),
    onSelect: () => onDelete(target.folder, path, target.kind),
    variant: 'danger',
  });

  if (target.kind === 'file') {
    items.push(
      { kind: 'separator' },
      {
        kind: 'action',
        label: t('notes:contextMenu.editTagLabel'),
        onSelect: () => onEditTagLabel?.(target.folder, target.path),
      },
      {
        kind: 'action',
        label: t('notes:contextMenu.editLinkLabel'),
        onSelect: () => onEditLinkLabel?.(target.folder, target.path),
      },
      {
        kind: 'action',
        label: t('notes:contextMenu.openInFileExplorer'),
        onSelect: () => onOpenInExplorer(target.folder, target.path),
      },
      {
        kind: 'action',
        label: t('notes:contextMenu.copyLink'),
        onSelect: () => onCopyLink(target),
      },
    );
  }

  return <ContextMenu items={items} x={target.x} y={target.y} onClose={onClose} />;
}
