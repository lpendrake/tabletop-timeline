// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { linkHintText, linkTooltipAt } from '../markdown-link-tooltip';

function makeState(doc: string) {
  return EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] });
}

function render(doc: string, pos: number, readOnly: boolean) {
  const tooltip = linkTooltipAt(makeState(doc), pos, 1, readOnly);
  return tooltip ? tooltip.create({} as EditorView).dom : null;
}

describe('linkTooltipAt', () => {
  it('hovering a markdown link shows a tooltip with its full URL and the Ctrl+click hint', () => {
    const url = 'https://example.com/a/very/long/path?query=1';
    const dom = render(`[Label](${url})`, 3, false)!;
    expect(dom.querySelector('.cm-md-link-tooltip-url')!.textContent).toBe(url);
    expect(dom.querySelector('.cm-md-link-tooltip-hint')!.textContent).toBe('Ctrl+click to open');
  });

  it('the hint says ⌘+click on macOS', () => {
    expect(linkHintText('https://example.com', false, true)).toBe('⌘+click to open');
    expect(linkHintText('https://example.com', false, false)).toBe('Ctrl+click to open');
  });

  it('the tooltip in a read-only editor says Click to open', () => {
    const dom = render('[Label](https://a.com)', 3, true)!;
    expect(dom.querySelector('.cm-md-link-tooltip-hint')!.textContent).toBe('Click to open');
  });

  it('hovering a wiki link or plain text shows no URL tooltip', () => {
    expect(linkTooltipAt(makeState('[[Bob|abc1]]'), 3, 1, false)).toBeNull();
    expect(linkTooltipAt(makeState('just text'), 3, 1, false)).toBeNull();
  });

  it('a relative link in a read-only editor shows the Ctrl+click hint', () => {
    const dom = render('[Label](factions/cult.md)', 3, true)!;
    expect(dom.querySelector('.cm-md-link-tooltip-hint')!.textContent).toBe('Ctrl+click to open');
  });

  it('hovering just before a link shows no tooltip', () => {
    expect(linkTooltipAt(makeState('ab [L](https://a.com)'), 3, -1, false)).toBeNull();
  });

  it('the tooltip hint uses ⌘ on macOS', () => {
    expect(linkHintText('https://a.com', false, true)).toBe('⌘+click to open');
  });
});
