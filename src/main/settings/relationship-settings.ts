import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  RelationshipDefaultKey,
  RelationshipDefaults,
} from '../../shared/relationships/index.js';
import { readJsonObject, writeJsonObject } from './settings-json.js';

/** Where each relationship default lives in `settings.json`; the holder keeps its original key. */
const DEFAULT_KEYS: Record<RelationshipDefaultKey, string> = {
  holder: 'defaultReputationHolder',
  observer: 'defaultReputationObserver',
  value: 'defaultReputationValue',
};

/** Whether an untrusted value (e.g. from IPC) names one of the defaults. */
export function isRelationshipDefaultKey(key: unknown): key is RelationshipDefaultKey {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(DEFAULT_KEYS, key);
}

/** This campaign's defaults for new directives. A missing, blank or non-string key reads as unset. */
export function getRelationshipDefaults(campaignPath: string): RelationshipDefaults {
  const obj = readJsonObject(path.join(campaignPath, 'settings.json'));
  const read = (key: RelationshipDefaultKey): string | null => {
    const value = obj[DEFAULT_KEYS[key]];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  };
  return { holder: read('holder'), observer: read('observer'), value: read('value') };
}

/** Sets one default, trimmed; null or blank removes its key. Other settings are kept. */
export function setRelationshipDefault(
  campaignPath: string,
  key: RelationshipDefaultKey,
  value: string | null,
): void {
  const file = path.join(campaignPath, 'settings.json');
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' && !fs.existsSync(file)) return;
  const obj = readJsonObject(file);
  if (trimmed === '') delete obj[DEFAULT_KEYS[key]];
  else obj[DEFAULT_KEYS[key]] = trimmed;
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
