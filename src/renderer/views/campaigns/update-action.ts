import type { UpdateInstall } from '../../../shared/app-update';
import { t } from '../../../shared/i18n';

/** The slice of `window.fsApi` an update click needs. */
export type UpdateApi = Pick<Window['fsApi'], 'installUpdate' | 'openExternal'>;

/** Shown on platforms where the update is downloaded from its release page. */
export function updateHint(install: UpdateInstall): string | null {
  return install.kind === 'release-page' ? t('campaigns:update.releasePageHint') : null;
}

export function updateButtonLabel(install: UpdateInstall, installing: boolean): string {
  if (install.kind === 'release-page') return t('campaigns:update.openDownloadPage');
  return installing ? t('campaigns:update.downloading') : t('campaigns:update.downloadAndInstall');
}

/** Installs in the app, or opens the release page in the browser. */
export async function startUpdate(install: UpdateInstall, api: UpdateApi): Promise<void> {
  if (install.kind === 'release-page') {
    await api.openExternal(install.url);
    return;
  }
  await api.installUpdate();
}
