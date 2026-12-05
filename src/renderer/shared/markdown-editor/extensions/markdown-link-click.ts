import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isExternalUrl } from '../../../../shared/external-url';
import { makePointerGuard } from './pointer-guard';

export interface MarkdownLinkClickConfig {
  onOpenExternal: (url: string) => void;
  onOpenInternal?: (rawUrl: string) => void;
  /** Read-only editors open web links with a plain click. */
  readOnly?: boolean;
}

type LinkNode = ReturnType<typeof syntaxTree>['topNode'];

export interface LinkAtPos {
  node: LinkNode;
  url: string;
}

/**
 * The markdown link (excluding the inner Link of a wiki link) at `pos`, with
 * its URL (surrounding `<>` stripped), or null. `side` is passed to
 * `resolveInner`: 1 resolves the node after `pos`, -1 the node before it.
 */
export function linkAtPos(state: EditorState, pos: number, side: -1 | 1 = 1): LinkAtPos | null {
  let node: LinkNode | null = syntaxTree(state).resolveInner(pos, side);
  while (node && node.name !== 'Link') node = node.parent;
  if (!node) return null;
  // Reject the inner Link node produced by a wiki-link [[label|id]] — same heuristic as decorations.ts:190
  const charBefore = node.from > 0 ? state.doc.sliceString(node.from - 1, node.from) : '';
  if (charBefore === '[') return null;
  for (let c = node.firstChild; c; c = c.nextSibling) {
    if (c.name === 'URL') {
      const url = state.doc
        .sliceString(c.from, c.to)
        .trim()
        .replace(/^<(.*)>$/, '$1');
      return { node, url };
    }
  }
  return null;
}

/** A plain click (no modifier) opens only web links, and only in read-only editors. */
export function opensOnPlainClick(url: string, readOnly: boolean): boolean {
  return readOnly && isExternalUrl(url);
}

export type LinkOpenAction = { kind: 'external' | 'internal'; url: string };

/**
 * Decide what a click at `pos` opens. Modifier clicks open any link; plain
 * clicks open only web links, and only in read-only editors.
 */
export function linkOpenAction(
  state: EditorState,
  pos: number,
  options: { modifier: boolean; readOnly: boolean },
): LinkOpenAction | null {
  const url = linkAtPos(state, pos)?.url;
  if (!url) return null;
  if (!options.modifier && !opensOnPlainClick(url, options.readOnly)) return null;
  return { kind: isExternalUrl(url) ? 'external' : 'internal', url };
}

export function markdownLinkClick(config: MarkdownLinkClickConfig): Extension {
  const readOnly = config.readOnly ?? false;
  const clickHandler = EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0) return false;

      const target = event.target as HTMLElement;
      if (!target.closest('.cm-md-link')) return false;

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null) return false;

      const action = linkOpenAction(view.state, pos, {
        modifier: event.metaKey || event.ctrlKey,
        readOnly,
      });
      if (!action) return false;

      event.preventDefault();
      event.stopPropagation();

      if (action.kind === 'external') config.onOpenExternal(action.url);
      else config.onOpenInternal?.(action.url);
      return true;
    },
  });

  return [makePointerGuard('.cm-md-link', { anyLeftClick: readOnly }), clickHandler];
}
