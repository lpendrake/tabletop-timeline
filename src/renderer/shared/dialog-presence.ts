/**
 * Whether a modal dialog is currently open: a confirm/alert dialog
 * (`ConfirmDialogProvider`) or any other dialog that registers itself while
 * it renders (e.g. the settings "About track kinds" help). Hosts behind a
 * dialog read it: the campaign settings modal leaves Escape to an open
 * dialog, and the peek stack keeps a hover peek open while a dialog's
 * full-screen backdrop is up, re-checking the hover state once the last
 * dialog closes (see `peek/stack.ts`).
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
export function registerDialogOpen(): () => void {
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
export function onDialogOpenChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isDialogOpen(): boolean {
  return openCount > 0;
}
