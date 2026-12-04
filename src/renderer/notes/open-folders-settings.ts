import { createSaveQueue } from '../shared/save-queue';

/** Folder toggles are frequent and settings.json may be under git, so writes are batched. */
export const OPEN_FOLDERS_SAVE_DELAY_MS = 500;

/** Reads the open sidebar folder keys for a campaign. Never throws. */
export async function loadOpenFolders(campaignPath: string): Promise<string[]> {
  try {
    const keys = await window.fsApi.getCampaignOpenNoteFolders(campaignPath);
    return Array.isArray(keys) ? keys : [];
  } catch {
    return [];
  }
}

/** Debounced writer of the open sidebar folder keys; the latest keys win. Save errors are swallowed. */
export function createOpenFoldersSaver(campaignPath: string): {
  save(keys: string[]): void;
  flush(): void;
} {
  const queue = createSaveQueue<string[]>((keys) => {
    try {
      window.fsApi.setCampaignOpenNoteFolders(campaignPath, keys).catch(() => {});
    } catch {
      // ignore — remembering open folders is a convenience
    }
  }, OPEN_FOLDERS_SAVE_DELAY_MS);
  return { save: queue.schedule, flush: queue.flush };
}
