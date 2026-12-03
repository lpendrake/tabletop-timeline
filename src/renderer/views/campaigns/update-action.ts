import type { UpdateInstall } from '../../../shared/app-update';

/** The slice of `window.fsApi` an update click needs. */
export type UpdateApi = Pick<Window['fsApi'], 'installUpdate' | 'openExternal'>;

/** Shown on platforms where the update is downloaded from its release page. */
export const RELEASE_PAGE_HINT =
  'Download the new disk image, then replace TableTop Timeline in Applications.';

export function updateHint(install: UpdateInstall): string | null {
  return install.kind === 'release-page' ? RELEASE_PAGE_HINT : null;
}

export function updateButtonLabel(install: UpdateInstall, installing: boolean): string {
  if (install.kind === 'release-page') return 'Open download page';
  return installing ? 'Downloading…' : 'Download & Install';
}

/** Installs in the app, or opens the release page in the browser. */
export async function startUpdate(install: UpdateInstall, api: UpdateApi): Promise<void> {
  if (install.kind === 'release-page') {
    await api.openExternal(install.url);
    return;
  }
  await api.installUpdate();
}
