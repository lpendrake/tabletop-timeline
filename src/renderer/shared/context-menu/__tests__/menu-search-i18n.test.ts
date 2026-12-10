// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { i18n } from '../../../../shared/i18n';
import { buildEditorMenuItems } from '../../markdown-editor/extensions/editor-context-menu';
import { filterMenu, splitKeywords } from '../menu-search';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('context menu search translations', () => {
  it('Context-menu search matches translated labels and keywords', async () => {
    i18n.addResourceBundle(
      'en-x-french',
      'editor',
      {
        contextMenu: { bold: 'Gras', keywords: { bold: 'fort, épais' } },
      },
      true,
      true,
    );
    await i18n.changeLanguage('en-x-french');

    const view = new EditorView({ state: EditorState.create({ doc: 'text' }) });
    const items = buildEditorMenuItems(view, { from: 0, to: 0 });
    const paths = (query: string) =>
      filterMenu(items, query).targets.map((target) => target.labels.join(' › '));

    expect(paths('gra')).toEqual(['Formatting › Gras']);
    expect(paths('épa')).toEqual(['Formatting › Gras']);
    expect(paths('strong')).toEqual([]);
    expect(splitKeywords('fort, épais,')).toEqual(['fort', 'épais']);
    expect(splitKeywords('标题，h1、标头, 头')).toEqual(['标题', 'h1', '标头', '头']);
  });
});
