import * as fs from 'node:fs';
import * as path from 'node:path';

/** Absolute paths of the workspace's campaign folders (direct subdirectories holding `campaign.md`), sorted. */
export function listCampaignDirs(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];
  return fs
    .readdirSync(rootDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(rootDir, e.name, 'campaign.md')))
    .map((e) => path.join(rootDir, e.name))
    .sort();
}
