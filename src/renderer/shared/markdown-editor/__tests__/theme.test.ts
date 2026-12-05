// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorThemeExtensions } from '../theme';

describe('shared markdown editor theme', () => {
  it('markdown links are styled as links outside the Notes view', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({ doc: 'x', extensions: [editorThemeExtensions] }),
      parent,
    });
    const css = Array.from(document.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');
    view.destroy();
    parent.remove();
    const rule = css.match(/\.cm-md-link\s*\{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('color: var(--theme-link)');
    expect(rule).toContain('underline');
    expect(rule).toContain('text-underline-offset: 2px');
    expect(rule).toContain('cursor: pointer');
  });
});
