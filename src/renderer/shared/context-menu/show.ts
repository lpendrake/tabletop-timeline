import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { ContextMenu } from './context-menu';
import type { ContextMenuItem, CaretAnchor, ContextMenuCloseReason } from './types';

export interface ContextMenuHandle {
  close(): void;
}

export interface ShowContextMenuOptions {
  anchor?: CaretAnchor;
  /** `query` is the search text at close time (`''` when not searching). */
  onClose?(reason: ContextMenuCloseReason | undefined, query: string): void;
  restoreFocus?: () => void;
  backspaceCloses?: boolean;
  escapeLeavesSearch?: boolean;
  spaceCloses?: boolean;
  searchOnOpen?: boolean;
  searchPrefix?: string;
  maxVisibleRows?: number;
}

/**
 * Imperative entry point for callers outside a React tree (e.g. a CodeMirror
 * span's native contextmenu handler). Mirrors `peek/show.ts`: mounts a fresh
 * root into a `document.body` host and tears it down on close.
 *
 * Order on select: `restoreFocus` runs first (or the default previous-focus
 * restore), then the selected item's `onSelect`, then the menu unmounts —
 * so an action that acts on e.g. an editor sees it focused again. See
 * `AGENTS.md`.
 */
export function showContextMenu(
  items: ContextMenuItem[],
  x: number,
  y: number,
  options?: ShowContextMenuOptions,
): ContextMenuHandle {
  const host = document.createElement('div');
  host.style.zIndex = '1500';
  document.body.appendChild(host);
  const root = createRoot(host);

  let destroyed = false;
  function destroy(reason?: ContextMenuCloseReason, query = '') {
    if (destroyed) return;
    destroyed = true;
    queueMicrotask(() => {
      root.unmount();
      host.remove();
    });
    options?.onClose?.(reason, query);
  }

  root.render(
    createElement(ContextMenu, {
      items,
      x,
      y,
      anchor: options?.anchor,
      restoreFocus: options?.restoreFocus,
      backspaceCloses: options?.backspaceCloses,
      escapeLeavesSearch: options?.escapeLeavesSearch,
      spaceCloses: options?.spaceCloses,
      searchOnOpen: options?.searchOnOpen,
      searchPrefix: options?.searchPrefix,
      maxVisibleRows: options?.maxVisibleRows,
      onClose: destroy,
    }),
  );

  return {
    close() {
      destroy();
    },
  };
}
