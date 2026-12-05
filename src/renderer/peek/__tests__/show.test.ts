// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';

let confirmFn: ReturnType<typeof import('../../shared/confirm-dialog/confirm-provider').useConfirm>;

vi.mock('../peek-window', async () => {
  const React = await import('react');
  const { useConfirm } = await import('../../shared/confirm-dialog/confirm-provider');
  const PeekWindow = React.forwardRef(function PeekWindow() {
    confirmFn = useConfirm();
    return React.createElement('div', { className: 'peek-window' });
  });
  return { PeekWindow };
});

import { showPeek, type PeekHandle } from '../show';

let handle: PeekHandle | null = null;
afterEach(() => {
  handle?.close();
  handle = null;
  document.body.innerHTML = '';
});

describe('showPeek', () => {
  it('a peek window can open the leave-app warning', async () => {
    const target = document.createElement('a');
    document.body.appendChild(target);
    act(() => {
      handle = showPeek({
        targetEl: target,
        linkInfo: { path: 'a.md' },
        fetcher: async () => '',
      });
    });
    expect(confirmFn).toBeDefined();
    act(() => {
      void confirmFn.confirm({ title: 'Some title', message: 'x' });
    });
    expect(document.querySelector('.confirm-dialog-panel')?.textContent).toContain('Some title');
  });
});
