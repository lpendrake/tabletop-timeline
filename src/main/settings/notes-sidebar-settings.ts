import * as fs from 'node:fs';
import * as path from 'node:path';
import { readJsonObject, writeJsonObject } from './settings-json.js';

const OPEN_FOLDERS_KEY = 'notesOpenFolders';

/**
 * Folder keys of the notes sidebar folders that are open in this campaign.
 * Anything unreadable or malformed reads as nothing open; bad entries are dropped. Never throws.
 */
export function getCampaignOpenNoteFolders(campaignPath: string): string[] {
  try {
    const value = readJsonObject(path.join(campaignPath, 'settings.json'))[OPEN_FOLDERS_KEY];
    if (!Array.isArray(value)) return [];
    const keys = value.filter(
      (entry): entry is string => typeof entry === 'string' && entry !== '',
    );
    return [...new Set(keys)];
  } catch {
    return [];
  }
}

/** Stores the open folder keys, keeping the other settings. An empty list removes the key. */
export function setCampaignOpenNoteFolders(campaignPath: string, keys: string[]): void {
  const file = path.join(campaignPath, 'settings.json');
  if (keys.length === 0 && !fs.existsSync(file)) return;

  const obj = readJsonObject(file);
  if (keys.length === 0) {
    delete obj[OPEN_FOLDERS_KEY];
  } else {
    obj[OPEN_FOLDERS_KEY] = keys;
  }
  writeJsonObject(file, obj);
}
