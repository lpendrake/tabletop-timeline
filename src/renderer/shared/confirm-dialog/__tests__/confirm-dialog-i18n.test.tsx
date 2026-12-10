// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { ConfirmDialogProvider, useConfirm } from '../confirm-provider';

function Opener({ action }: { action: 'confirm' | 'alert' }) {
  const { confirm, alert } = useConfirm();
  return (
    <button
      type="button"
      data-testid="trigger"
      onClick={() => {
        if (action === 'confirm') void confirm({ message: '⟦Sure?⟧', title: '⟦Title⟧' });
        else void alert({ message: '⟦Done⟧' });
      }}
    />
  );
}

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

function open(action: 'confirm' | 'alert') {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ConfirmDialogProvider>
        <Opener action={action} />
      </ConfirmDialogProvider>,
    ),
  );
  act(() => {
    container.querySelector<HTMLButtonElement>('[data-testid="trigger"]')!.click();
  });
}

describe('confirm dialog translations', () => {
  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    await restore?.();
    restore = undefined;
  });

  it('Confirm and alert dialogs translate their default buttons', async () => {
    restore = await installPseudoLocale();
    open('confirm');
    const buttons = Array.from(document.querySelectorAll('.confirm-dialog-buttons button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['⟦Cancel⟧', '⟦OK⟧']);
    expect(untranslatedText(document.body)).toEqual([]);

    act(() => root.unmount());
    open('alert');
    const alertButtons = Array.from(document.querySelectorAll('.confirm-dialog-buttons button'));
    expect(alertButtons.map((b) => b.textContent)).toEqual(['⟦OK⟧']);
  });
});
