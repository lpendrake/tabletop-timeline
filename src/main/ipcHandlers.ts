import { ipcMain, dialog, app, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseMatter, stringifyMatter } from '../shared/matter.js';
import { generateShortId } from '../shared/ids.js';
import { t } from '../shared/i18n/index.js';
import { isExternalUrl } from '../shared/external-url.js';
import { buildEntityIndex } from './entity-index.js';
import { registerTimelineIpcHandlers } from './timelineIpcHandlers.js';
import { registerEntityIndexHandlers } from './entity-index-handlers.js';
import { ensureEventTemplate, readTemplate } from './event-template.js';
import {
  getWorkspaceDefaultTheme,
  setWorkspaceDefaultTheme,
  getCampaignTheme,
  setCampaignTheme,
  getCampaignOverrides,
} from './settings/theme-settings.js';
import {
  getCampaignDefaultView,
  setCampaignDefaultView,
} from './settings/default-view-settings.js';
import {
  getCampaignOpenNoteFolders,
  setCampaignOpenNoteFolders,
} from './settings/notes-sidebar-settings.js';
import { setCampaignVersion } from './migration/campaign-version.js';
import { LATEST_VERSION } from './migration/registry.js';
import { writeNewFile } from './write-new-file.js';
import { readRootDir } from './settings/root-dir.js';
import { getSettings, saveSettings } from './settings/app-config.js';
import { registerRelationshipsIpcHandlers } from './relationships-ipc-handlers.js';
import { setDefaultReputationHolder } from './settings/relationship-settings.js';

export function registerIpcHandlers() {
  // Directory Selection
  ipcMain.handle('dialog:selectDirectory', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
    });
    if (result.canceled) return null;
    return result.filePaths[0];
  });

  // File Selection
  ipcMain.handle('dialog:selectFile', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
    });
    if (result.canceled) return null;
    return result.filePaths[0];
  });

  // Settings
  ipcMain.handle('settings:getRootDir', async () => {
    return readRootDir();
  });

  ipcMain.handle('settings:setRootDir', async (_event, rootDir: string) => {
    const settings = getSettings();
    settings.rootDir = rootDir;
    saveSettings(settings);
  });

  // Theme Settings
  ipcMain.handle('themeSettings:getWorkspaceDefault', (_event, rootDir: string) =>
    getWorkspaceDefaultTheme(rootDir),
  );

  ipcMain.handle('themeSettings:setWorkspaceDefault', (_event, rootDir: string, themeId: string) =>
    setWorkspaceDefaultTheme(rootDir, themeId),
  );

  ipcMain.handle('themeSettings:getCampaign', (_event, campaignPath: string) =>
    getCampaignTheme(campaignPath),
  );

  ipcMain.handle(
    'themeSettings:setCampaign',
    (_event, campaignPath: string, themeId: string | null) =>
      setCampaignTheme(campaignPath, themeId),
  );

  ipcMain.handle('themeSettings:getCampaignOverrides', (_event, campaignPaths: string[]) =>
    getCampaignOverrides(campaignPaths),
  );

  // Default View Settings
  ipcMain.handle('defaultViewSettings:getCampaign', (_event, campaignPath: string) =>
    getCampaignDefaultView(campaignPath),
  );
  ipcMain.handle(
    'defaultViewSettings:setCampaign',
    (_event, campaignPath: string, view: string | null) =>
      setCampaignDefaultView(campaignPath, view),
  );

  // Notes Sidebar Settings
  ipcMain.handle('notesSidebarSettings:getOpenFolders', (_event, campaignPath: string) =>
    getCampaignOpenNoteFolders(campaignPath),
  );
  ipcMain.handle(
    'notesSidebarSettings:setOpenFolders',
    (_event, campaignPath: string, keys: string[]) =>
      setCampaignOpenNoteFolders(campaignPath, keys),
  );

  // Campaign Management
  ipcMain.handle('campaign:scan', async (_event, rootDir: string) => {
    try {
      if (!fs.existsSync(rootDir)) return [];
      const entries = fs.readdirSync(rootDir, { withFileTypes: true });
      const campaigns = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const campaignPath = path.join(rootDir, entry.name);
          const configPath = path.join(campaignPath, 'campaign.md');

          if (fs.existsSync(configPath)) {
            try {
              const content = fs.readFileSync(configPath, 'utf-8');
              const { data, content: body } = parseMatter(content);

              let id = data.id;
              if (!id) {
                id = generateShortId();
                const updatedContent = stringifyMatter(body, { ...data, id });
                fs.writeFileSync(configPath, updatedContent, 'utf-8');
              }

              campaigns.push({
                id,
                name: data.name || entry.name,
                description: data.description || '',
                folderName: entry.name,
                path: campaignPath,
              });
            } catch (error) {
              // A campaign.md that cannot be parsed (front matter that is not readable YAML/JSON)
              // is skipped so the other campaigns still load.
              console.error(`Skipping campaign ${entry.name}:`, error);
            }
          }
        }
      }
      return campaigns;
    } catch (error) {
      console.error('Failed to scan campaigns:', error);
      return [];
    }
  });

  ipcMain.handle(
    'campaign:create',
    async (_event, rootDir: string, name: string, description: string) => {
      try {
        const folderName = name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '_')
          .replace(/_+/g, '_');
        const campaignPath = path.join(rootDir, folderName);

        if (fs.existsSync(campaignPath)) {
          return { success: false, error: t('main:campaign.alreadyExists') };
        }

        // Create directory structure
        fs.mkdirSync(campaignPath, { recursive: true });
        fs.mkdirSync(path.join(campaignPath, 'notes'), { recursive: true });
        fs.mkdirSync(path.join(campaignPath, 'timeline'), { recursive: true });
        fs.mkdirSync(path.join(campaignPath, 'relationships'), { recursive: true });
        ensureEventTemplate(campaignPath);

        // Create campaign.md with frontmatter
        const id = generateShortId();
        const configContent = `---
id: ${id}
name: ${name}
description: ${description}
---

${description}
`;
        fs.writeFileSync(path.join(campaignPath, 'campaign.md'), configContent);
        fs.writeFileSync(
          path.join(campaignPath, 'timeline', 'state.json'),
          JSON.stringify({ in_game_now: '', campaign_start: '' }, null, 2),
        );

        // Every new campaign starts with a "The Party" note, set as the
        // default holder for reputation-style directives (the GM almost
        // always wants faction reputation tracked against the party).
        const partyId = generateShortId();
        const partyContent = `---\nid: ${partyId}\ntitle: The Party\n---\n# The Party\n\n## Members\n\n- Member 1\n- Member 2\n- Member 3\n- Member 4\n`;
        writeNewFile(path.join(campaignPath, 'notes', 'party', 'the-party.md'), partyContent);
        setDefaultReputationHolder(campaignPath, partyId);

        // Stamp the new campaign with the latest known migration version so it
        // skips all existing migrations the first time it is opened.
        setCampaignVersion(campaignPath, LATEST_VERSION);

        return { success: true, path: campaignPath };
      } catch (error: unknown) {
        console.error('Failed to create campaign:', error);
        return {
          success: false,
          error: error instanceof Error ? error.message : t('main:campaign.unknownError'),
        };
      }
    },
  );

  // File System Handlers
  ipcMain.handle('fs:readDir', async (_event, dirPath: string) => {
    try {
      if (!fs.existsSync(dirPath)) return [];
      const files = fs.readdirSync(dirPath, { withFileTypes: true });
      return files.map((file) => ({
        name: file.name,
        isDirectory: file.isDirectory(),
        path: path.join(dirPath, file.name),
      }));
    } catch (error) {
      console.error('Failed to read directory:', error);
      return [];
    }
  });

  ipcMain.handle('fs:read', async (_event, filePath: string) => {
    try {
      if (fs.existsSync(filePath)) {
        return fs.readFileSync(filePath, 'utf-8');
      }
      return null;
    } catch (error) {
      console.error('Failed to read file:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:mkdir', async (_event, dirPath: string) => {
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      return true;
    } catch (error) {
      console.error('Failed to create directory:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:write', async (_event, filePath: string, content: string) => {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, content, 'utf-8');
      return true;
    } catch (error) {
      console.error('Failed to write file:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:writeNew', async (_event, filePath: string, content: string) => {
    return writeNewFile(filePath, content);
  });

  ipcMain.handle('fs:delete', async (_event, filePath: string) => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to delete file:', error);
      throw error;
    }
  });

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    if (!isExternalUrl(url)) return false;
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle('shell:showItemInFolder', async (_event, filePath: string) => {
    try {
      const normalized = path.resolve(filePath);
      if (fs.existsSync(normalized)) {
        shell.showItemInFolder(normalized);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to show item in folder:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:trash', async (_event, filePath: string) => {
    try {
      const normalized = path.resolve(filePath);
      if (fs.existsSync(normalized)) {
        await shell.trashItem(normalized);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to trash item:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:rename', async (_event, oldPath: string, newPath: string) => {
    try {
      if (fs.existsSync(oldPath)) {
        const dir = path.dirname(newPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.renameSync(oldPath, newPath);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to rename:', error);
      throw error;
    }
  });

  ipcMain.handle('fs:writeBuffer', async (_event, filePath: string, buffer: Uint8Array) => {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, Buffer.from(buffer));
      return true;
    } catch (error) {
      console.error('Failed to write buffer:', error);
      throw error;
    }
  });

  ipcMain.handle('entity:buildIndex', async (_event, campaignPath: string) => {
    try {
      return buildEntityIndex(campaignPath);
    } catch (error) {
      console.error('Failed to build entity index:', error);
      return [];
    }
  });

  ipcMain.handle('notes:ensureDirs', async (_event, notesDir: string) => {
    try {
      const dirs = ['player characters', 'factions', 'locations', 'npcs', 'plots'];
      for (const dir of dirs) {
        const fullPath = path.join(notesDir, dir);
        if (!fs.existsSync(fullPath)) {
          fs.mkdirSync(fullPath, { recursive: true });
        }
      }
      return true;
    } catch (error) {
      console.error('Failed to ensure note directories:', error);
      return false;
    }
  });

  registerTimelineIpcHandlers();
  registerEntityIndexHandlers();
  registerRelationshipsIpcHandlers();

  ipcMain.handle('template:read', async (_event, campaignPath: string, name: string) =>
    readTemplate(campaignPath, name),
  );

  ipcMain.handle('app:getVersion', () => app.getVersion());
}
