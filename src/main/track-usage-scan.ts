import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseDirectives } from '../shared/relationships/index.js';
import { listCampaignDirs } from './campaign-list.js';
import { relationshipInputFromContent, walkRelationshipFiles } from './relationships-index.js';

/** True when the file holds a real directive of this track; a file that cannot be read or parsed does not. */
function fileUsesTrack(campaignPath: string, relPath: string, trackId: string): boolean {
  try {
    const content = fs.readFileSync(path.join(campaignPath, relPath), 'utf-8');
    if (!content.includes(`{{${trackId}.`)) return false;
    const { source } = relationshipInputFromContent(relPath, content);
    return parseDirectives(source).directives.some((d) => d.trackId === trackId);
  } catch (error) {
    console.error(`Skipping ${relPath}:`, error);
    return false;
  }
}

/** Stops at the first file that uses the track. A campaign whose folders cannot be read counts as not using it. */
function campaignUsesTrack(campaignPath: string, trackId: string): boolean {
  try {
    for (const relPath of walkRelationshipFiles(campaignPath)) {
      if (fileUsesTrack(campaignPath, relPath, trackId)) return true;
    }
  } catch (error) {
    console.error(`Skipping unreadable campaign ${campaignPath}:`, error);
  }
  return false;
}

/** How many campaigns in the workspace have at least one directive of this track. Read-only. */
export function countCampaignsUsingTrack(rootDir: string, trackId: string): number {
  return listCampaignDirs(rootDir).filter((dir) => campaignUsesTrack(dir, trackId)).length;
}
