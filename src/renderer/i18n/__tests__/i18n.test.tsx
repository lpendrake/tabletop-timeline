// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { installPseudoLocale } from '../../../shared/i18n/__tests__/pseudo-locale';
import { i18n, useTranslation } from '../index';
import { untranslatedText } from './untranslated-text';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function CancelButton() {
  const { t } = useTranslation();
  return <button>{t('common:cancel')}</button>;
}

let root: Root | undefined;
let container: HTMLElement | undefined;

function mount(element: React.ReactElement) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(element));
  return container;
}

describe('renderer i18n', () => {
  afterEach(async () => {
    act(() => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
    await i18n.changeLanguage('en');
  });

  it('Components show English text with no test setup', () => {
    const el = mount(<CancelButton />);
    expect(el.textContent).toBe('Cancel');
  });

  it('Switching language re-renders components that use useTranslation', async () => {
    const el = mount(<CancelButton />);
    const restore = await installPseudoLocale();
    expect(el.textContent).toBe('⟦Cancel⟧');
    await act(restore);
    expect(el.textContent).toBe('Cancel');
  });

  it('untranslatedText reports unwrapped text and attributes, and ignores allowed values and skipped regions', () => {
    mount(
      <div>
        <span>⟦Wrapped⟧</span>
        <span>Bare text</span>
        <span>⟦outer ⟦inner⟧ more⟧</span>
        <button title="Bare title" aria-label="⟦ok⟧" />
        <input placeholder="Search" />
        <img alt="⟦Picture⟧" />
        <span>12:30</span>
        <span>Allowed</span>
        <span>Pattern 42</span>
        <div className="doc">User document text</div>
      </div>,
    );
    expect(
      untranslatedText(document.body, { allow: ['Allowed', /^Pattern/], skip: ['.doc'] }),
    ).toEqual(['Bare text', 'Bare title', 'Search']);
  });
});
