import { describe, it, expect, vi } from 'vitest';
import { startUpdate, updateButtonLabel } from '../update-action';

const releasePage = {
  kind: 'release-page',
  url: 'https://github.com/o/r/releases/tag/v1.2.3',
} as const;

function fakeApi() {
  return {
    installUpdate: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(true),
  };
}

describe('update button', () => {
  it('an update offered on its release page opens that page instead of installing', async () => {
    const api = fakeApi();

    await startUpdate(releasePage, api);

    expect(api.openExternal).toHaveBeenCalledWith(releasePage.url);
    expect(api.installUpdate).not.toHaveBeenCalled();
    expect(updateButtonLabel(releasePage, false)).toBe('Open download page');
  });

  it('an update that installs in the app downloads and installs when clicked', async () => {
    const api = fakeApi();

    await startUpdate({ kind: 'in-app' }, api);

    expect(api.installUpdate).toHaveBeenCalledOnce();
    expect(api.openExternal).not.toHaveBeenCalled();
    expect(updateButtonLabel({ kind: 'in-app' }, false)).toBe('Download & Install');
    expect(updateButtonLabel({ kind: 'in-app' }, true)).toBe('Downloading…');
  });
});
