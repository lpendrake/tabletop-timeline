/**
 * Whether a confirm/alert dialog is currently open, updated by
 * `ConfirmDialogProvider` while it renders one. Hosts that a dialog's
 * full-screen backdrop would otherwise disturb read it: the peek stack keeps a
 * hover peek open while a dialog opened from it is up, and re-checks the hover
 * state once the last dialog closes (see `peek/stack.ts`).
 */

type Listener = (open: boolean) => void;

let openCount = 0;
const listeners = new Set<Listener>();

function notify(): void {
  const open = openCount > 0;
  for (const listener of listeners) listener(open);
}

/**
 * Registers one open dialog and returns the function that unregisters it.
 * Listeners are notified only on the 0→1 and 1→0 transitions.
 */
export function registerConfirmDialogOpen(): () => void {
  openCount++;
  if (openCount === 1) notify();
  let unregistered = false;
  return () => {
    if (unregistered) return;
    unregistered = true;
    openCount = Math.max(0, openCount - 1);
    if (openCount === 0) notify();
  };
}

/** Subscribes to open/close transitions; returns the unsubscribe function. */
export function onConfirmDialogOpenChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isConfirmDialogOpen(): boolean {
  return openCount > 0;
}
