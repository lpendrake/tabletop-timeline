import { describe, it, expect, vi } from 'vitest';
import { openExternalWithConfirm } from '../open-external-link';

describe('openExternalWithConfirm', () => {
  it('openExternalWithConfirm opens the URL only after the user confirms', async () => {
    const openExternal = vi.fn().mockResolvedValue(true);
    let answer!: (v: boolean) => void;
    const confirm = vi.fn(() => new Promise<boolean>((r) => (answer = r)));

    const done = openExternalWithConfirm('https://example.com/a', confirm, openExternal);
    expect(openExternal).not.toHaveBeenCalled();
    answer(true);
    await done;

    expect(openExternal).toHaveBeenCalledWith('https://example.com/a');
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Open link in your browser?',
        confirmLabel: 'Open link',
        cancelLabel: 'Cancel',
      }),
    );
  });

  it('openExternalWithConfirm does nothing when the user cancels', async () => {
    const openExternal = vi.fn();
    await openExternalWithConfirm('https://example.com', async () => false, openExternal);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('the confirmation message shows the full URL being opened', async () => {
    const url = 'https://example.com/a/very/long/path?query=1&other=two#frag';
    const confirm = vi.fn().mockResolvedValue(false);
    await openExternalWithConfirm(url, confirm, vi.fn());
    expect(confirm.mock.calls[0][0].message).toBe(
      `You're leaving TableTop Timeline to open this link in your default browser:\n${url}`,
    );
  });
});
