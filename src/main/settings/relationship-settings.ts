import * as fs from 'node:fs';
import * as path from 'node:path';
import { readJsonObject, writeJsonObject } from './settings-json.js';

export function getDefaultReputationHolder(campaignPath: string): string | null {
  try {
    const file = path.join(campaignPath, 'settings.json');
    const obj = readJsonObject(file);
    const value = obj.defaultReputationHolder;
    return typeof value === 'string' && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function setDefaultReputationHolder(campaignPath: string, id: string | null): void {
  const file = path.join(campaignPath, 'settings.json');

  if (id === null) {
    if (!fs.existsSync(file)) return;
    const obj = readJsonObject(file);
    delete obj.defaultReputationHolder;
    writeJsonObject(file, obj);
    return;
  }

  const obj = readJsonObject(file);
  obj.defaultReputationHolder = id;
  writeJsonObject(file, obj);
}

/** Ids of the relationship tracks switched off for this campaign. Missing or malformed → none. */
export function getDisabledTracks(campaignPath: string): string[] {
  try {
    const value = readJsonObject(path.join(campaignPath, 'settings.json')).disabledTracks;
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Turns a track on or off for one campaign and returns the new sorted list; the key is removed when empty. */
export function setTrackEnabled(campaignPath: string, trackId: string, enabled: boolean): string[] {
  const file = path.join(campaignPath, 'settings.json');
  const disabled = new Set(getDisabledTracks(campaignPath));
  if (enabled) disabled.delete(trackId);
  else disabled.add(trackId);
  const next = [...disabled].sort();

  if (next.length === 0 && !fs.existsSync(file)) return next;
  const obj = readJsonObject(file);
  if (next.length === 0) delete obj.disabledTracks;
  else obj.disabledTracks = next;
  writeJsonObject(file, obj);
  return next;
}
