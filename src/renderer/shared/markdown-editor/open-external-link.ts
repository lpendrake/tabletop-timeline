import type { ConfirmOptions } from '../confirm-dialog/confirm-provider';

/** Asks before leaving the app, then opens `url` in the default browser only if confirmed. */
export async function openExternalWithConfirm(
  url: string,
  confirm: (options: ConfirmOptions) => Promise<boolean>,
  openExternal: (url: string) => Promise<unknown>,
): Promise<void> {
  const confirmed = await confirm({
    title: 'Open link in your browser?',
    message: `You're leaving TableTop Timeline to open this link in your default browser:\n${url}`,
    confirmLabel: 'Open link',
    cancelLabel: 'Cancel',
  });
  if (!confirmed) return;
  try {
    await openExternal(url);
  } catch (err) {
    console.error('Failed to open link in the default browser', err);
  }
}
