import type { EditorState, Extension } from '@codemirror/state';
import { hoverTooltip, type Tooltip } from '@codemirror/view';
import { t } from '../../../../shared/i18n';
import { linkAtPos, opensOnPlainClick } from './markdown-link-click';

export interface MarkdownLinkTooltipConfig {
  readOnly: boolean;
}

function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
}

export function linkHintText(url: string, readOnly: boolean, isMac: boolean): string {
  if (opensOnPlainClick(url, readOnly)) return t('editor:linkTooltip.clickToOpen');
  return t('editor:linkTooltip.modifierClickToOpen', { modifier: isMac ? '⌘' : 'Ctrl' });
}

/** Tooltip for the markdown link at `pos`, or null when there is none. */
export function linkTooltipAt(
  state: EditorState,
  pos: number,
  side: -1 | 1,
  readOnly: boolean,
): Tooltip | null {
  const link = linkAtPos(state, pos, side);
  if (!link) return null;
  const { node, url } = link;
  return {
    pos: node.from,
    end: node.to,
    above: true,
    create() {
      const dom = document.createElement('div');
      dom.className = 'cm-md-link-tooltip';
      dom.setAttribute('role', 'tooltip');
      const urlEl = document.createElement('div');
      urlEl.className = 'cm-md-link-tooltip-url';
      urlEl.textContent = url;
      const hintEl = document.createElement('div');
      hintEl.className = 'cm-md-link-tooltip-hint';
      hintEl.textContent = linkHintText(url, readOnly, isMacPlatform());
      dom.append(urlEl, hintEl);
      return { dom };
    },
  };
}

export function markdownLinkTooltip(config: MarkdownLinkTooltipConfig): Extension {
  return hoverTooltip((view, pos, side) => linkTooltipAt(view.state, pos, side, config.readOnly));
}
