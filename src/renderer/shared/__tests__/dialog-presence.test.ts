import { describe, it, expect, vi } from 'vitest';
import { isDialogOpen, onDialogOpenChange, registerDialogOpen } from '../dialog-presence';

describe('dialog presence', () => {
  it('counts registrations and notifies only on the 0↔1 transitions', () => {
    const listener = vi.fn();
    const unsubscribe = onDialogOpenChange(listener);
    expect(isDialogOpen()).toBe(false);

    const first = registerDialogOpen();
    const second = registerDialogOpen();
    expect(isDialogOpen()).toBe(true);
    expect(listener.mock.calls).toEqual([[true]]);

    first();
    expect(isDialogOpen()).toBe(true);
    second();
    expect(isDialogOpen()).toBe(false);
    expect(listener.mock.calls).toEqual([[true], [false]]);
    unsubscribe();
  });

  it('an unregister called twice counts once', () => {
    const other = registerDialogOpen();
    const unregister = registerDialogOpen();
    unregister();
    unregister();
    expect(isDialogOpen()).toBe(true);
    other();
    expect(isDialogOpen()).toBe(false);
  });
});
