// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EditorView } from '@codemirror/view';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { markdownLinkClick, type MarkdownLinkClickConfig } from '../markdown-link-click';

const views: EditorView[] = [];
afterEach(() => {
  views.forEach((v) => v.destroy());
  views.length = 0;
});

/** Clicks inside the link label of `doc`; posAtCoords is stubbed because happy-dom has no layout. */
function click(doc: string, config: Partial<MarkdownLinkClickConfig>, init: MouseEventInit = {}) {
  const onOpenExternal = vi.fn();
  const onOpenInternal = vi.fn();
  const view = new EditorView({
    doc,
    parent: document.body,
    extensions: [
      markdown({ base: markdownLanguage }),
      markdownLinkClick({ onOpenExternal, onOpenInternal, ...config }),
    ],
  });
  views.push(view);
  vi.spyOn(view, 'posAtCoords').mockReturnValue(3);
  const label = document.createElement('span');
  label.className = 'cm-md-link';
  view.contentDOM.appendChild(label);
  label.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }),
  );
  return { onOpenExternal, onOpenInternal };
}

describe('markdownLinkClick', () => {
  it('Ctrl/Cmd+click on a web link in an editable editor calls onOpenExternal with its URL', () => {
    const { onOpenExternal } = click('[A](https://a.com)', { readOnly: false }, { ctrlKey: true });
    expect(onOpenExternal).toHaveBeenCalledWith('https://a.com');
    const mac = click('[A](https://a.com)', { readOnly: false }, { metaKey: true });
    expect(mac.onOpenExternal).toHaveBeenCalledWith('https://a.com');
  });

  it('plain click on a web link in an editable editor does not open it', () => {
    const { onOpenExternal, onOpenInternal } = click('[A](https://a.com)', { readOnly: false });
    expect(onOpenExternal).not.toHaveBeenCalled();
    expect(onOpenInternal).not.toHaveBeenCalled();
  });

  it('plain click on a web link in a read-only editor calls onOpenExternal', () => {
    const { onOpenExternal } = click('[A](https://a.com)', { readOnly: true });
    expect(onOpenExternal).toHaveBeenCalledWith('https://a.com');
  });

  it('plain click on a relative link in a read-only editor opens nothing', () => {
    const { onOpenExternal, onOpenInternal } = click('[A](notes/a.md)', { readOnly: true });
    expect(onOpenExternal).not.toHaveBeenCalled();
    expect(onOpenInternal).not.toHaveBeenCalled();
  });

  it('Ctrl/Cmd+click on a relative link calls onOpenInternal, not onOpenExternal', () => {
    const { onOpenExternal, onOpenInternal } = click('[A](notes/a.md)', {}, { ctrlKey: true });
    expect(onOpenInternal).toHaveBeenCalledWith('notes/a.md');
    expect(onOpenExternal).not.toHaveBeenCalled();
  });
});
