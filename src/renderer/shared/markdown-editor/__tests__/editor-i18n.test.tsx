// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { createRef } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import type { ContextMenuItem } from '../../context-menu/types';
import { FormatToolbar } from '../format-toolbar';
import { buildEditorMenuItems } from '../extensions/editor-context-menu';
import { linkTooltipAt } from '../extensions/markdown-link-tooltip';
import { openExternalWithConfirm } from '../open-external-link';
import {
  codeBlockTemplate,
  imageTemplate,
  linkTemplate,
  tableTemplate,
} from '../domain/markdown/insert-templates';

let root: Root | undefined;
let container: HTMLElement | undefined;
let restore: (() => Promise<void>) | undefined;

afterEach(async () => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  await restore?.();
  restore = undefined;
});

function labelsOf(items: readonly ContextMenuItem[]): string[] {
  return items.flatMap((item) => {
    if (item.kind === 'separator') return [];
    if (item.kind === 'submenu') return [item.label, ...labelsOf(item.items)];
    return [item.label];
  });
}

function keywordsOf(items: readonly ContextMenuItem[]): string[] {
  return items.flatMap((item) => {
    if (item.kind === 'submenu') return keywordsOf(item.items);
    return item.kind === 'action' ? (item.keywords ?? []) : [];
  });
}

describe('markdown editor translations', () => {
  it('The editor context menu and format toolbar labels and tooltips are translated', async () => {
    restore = await installPseudoLocale();

    const view = new EditorView({
      state: EditorState.create({
        doc: 'text',
        extensions: [markdown({ base: markdownLanguage })],
      }),
    });
    const items = buildEditorMenuItems(view, { from: 0, to: 4 });
    const labels = labelsOf(items);
    expect(labels.length).toBe(15);
    expect(labels.filter((label) => !/^⟦.*⟧$/.test(label))).toEqual([]);
    const keywords = keywordsOf(items);
    expect(keywords.length).toBe(8);
    expect(keywords.filter((word) => !/[⟦⟧]/.test(word))).toEqual([]);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const viewRef = createRef<EditorView | null>() as React.MutableRefObject<EditorView | null>;
    act(() => root!.render(<FormatToolbar viewRef={viewRef} isEditable={true} />));
    expect(container.querySelectorAll('[title]').length).toBe(11);
    // B, I and S are the glyphs of the bold, italic and strikethrough buttons.
    expect(untranslatedText(document.body, { allow: ['B', 'I', 'S'] })).toEqual([]);
  });

  it('Link tooltips and the open-external-link prompt are translated', async () => {
    restore = await installPseudoLocale();

    const state = EditorState.create({
      doc: '[Label](https://example.com)',
      extensions: [markdown({ base: markdownLanguage })],
    });
    const hint = (readOnly: boolean) =>
      linkTooltipAt(state, 3, 1, readOnly)!
        .create({} as EditorView)
        .dom.querySelector('.cm-md-link-tooltip-hint')!.textContent;
    expect(hint(true)).toBe('⟦Click to open⟧');
    expect(hint(false)).toBe('⟦Ctrl+click to open⟧');

    const confirm = vi.fn().mockResolvedValue(false);
    await openExternalWithConfirm('https://example.com', confirm, vi.fn());
    const options = confirm.mock.calls[0][0];
    expect(options.title).toBe('⟦Open link in your browser?⟧');
    expect(options.message).toBe(
      "⟦You're leaving TableTop Timeline to open this link in your default browser:\nhttps://example.com⟧",
    );
    expect(options.confirmLabel).toBe('⟦Open link⟧');
  });

  it("Text the editor inserts into the user's document stays English", async () => {
    restore = await installPseudoLocale();
    const inserted = [
      linkTemplate().insert,
      imageTemplate().insert,
      tableTemplate().insert,
      codeBlockTemplate().insert,
    ].join('\n');
    expect(inserted).not.toContain('⟦');
    expect(linkTemplate().insert).toBe('[label](url)');
    expect(tableTemplate().insert).toContain('Header');
  });
});
