// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { ContextMenu } from '../../context-menu/context-menu';
import { SearchablePicker } from '../searchable-picker';

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

function mount(element: React.ReactElement) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(element));
}

function type(input: HTMLInputElement, value: string) {
  act(() => {
    fireEvent.change(input, { target: { value } });
  });
}

describe('picker and context menu translations', () => {
  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    await restore?.();
    restore = undefined;
  });

  it('Searchable picker and context menu empty, pinned and all labels are translated', async () => {
    restore = await installPseudoLocale();
    const options = [{ id: 'a', path: 'alpha' }];
    mount(
      <SearchablePicker
        options={options}
        pinned={[{ id: 'a', path: 'alpha' }]}
        onPick={vi.fn()}
        placeholder="⟦Search⟧"
      />,
    );
    const headers = Array.from(container.querySelectorAll('.searchable-picker-group'));
    expect(headers.length).toBe(2);
    expect(headers.map((h) => h.textContent)).toEqual(['⟦Pinned⟧', '⟦All⟧']);
    type(container.querySelector('input')!, 'zzz');
    expect(container.querySelector('.searchable-picker-empty')!.textContent).toBe('⟦No matches⟧');
    expect(untranslatedText(document.body, { allow: [] })).toEqual([]);

    act(() => root.unmount());
    container.remove();
    mount(
      <ContextMenu
        items={[{ kind: 'action', label: '⟦Item⟧', onSelect: vi.fn() }]}
        x={0}
        y={0}
        onClose={vi.fn()}
        searchOnOpen
      />,
    );
    type(document.querySelector<HTMLInputElement>('.context-menu-search-input')!, 'zzz');
    expect(document.querySelector('.context-menu-search-echo')!.textContent).toBe('⟦No matches⟧');
    expect(untranslatedText(document.body)).toEqual([]);
  });
});
