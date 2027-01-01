import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn),
  },
  dialog: {
    showOpenDialog: vi.fn(),
  },
  app: {
    getPath: vi.fn(() => os.tmpdir()),
    getVersion: vi.fn(() => '0.0.0'),
  },
  shell: {
    openExternal: vi.fn(),
    showItemInFolder: vi.fn(),
    trashItem: vi.fn(),
  },
}));

vi.mock('../timelineIpcHandlers.js', () => ({
  registerTimelineIpcHandlers: vi.fn(),
}));

vi.mock('../entity-index-handlers.js', () => ({
  registerEntityIndexHandlers: vi.fn(),
}));

import { registerIpcHandlers } from '../ipcHandlers.js';
import { LATEST_VERSION } from '../migration/registry.js';
import { getCampaignVersion } from '../migration/campaign-version.js';
import { installPseudoLocale } from '../../shared/i18n/__tests__/pseudo-locale.js';
import { getRelationshipDefaults } from '../settings/relationship-settings.js';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-ipc-test-'));
  tmpDirs.push(dir);
  return dir;
}

beforeEach(() => {
  handlers.clear();
  registerIpcHandlers();
});

let restoreLanguage: (() => Promise<void>) | undefined;

afterEach(async () => {
  await restoreLanguage?.();
  restoreLanguage = undefined;
  vi.restoreAllMocks();
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tmpDirs.length = 0;
});

describe('campaign:create IPC handler', () => {
  it('creates the campaign folder structure and returns success', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const result = (await create({}, rootDir, 'My Campaign', 'A description')) as {
      success: boolean;
      path?: string;
    };

    expect(result.success).toBe(true);
    expect(result.path).toBeDefined();

    const campaignPath = result.path!;
    expect(fs.existsSync(path.join(campaignPath, 'notes'))).toBe(true);
    expect(fs.existsSync(path.join(campaignPath, 'timeline'))).toBe(true);
    expect(fs.existsSync(path.join(campaignPath, 'relationships'))).toBe(true);
  });

  it('writes campaign.md with id, name and description frontmatter', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const result = (await create({}, rootDir, 'Hero Quest', 'Epic adventure')) as {
      success: boolean;
      path?: string;
    };

    expect(result.success).toBe(true);

    const campaignMd = fs.readFileSync(path.join(result.path!, 'campaign.md'), 'utf-8');
    expect(campaignMd).toContain('name: Hero Quest');
    expect(campaignMd).toContain('description: Epic adventure');
    expect(campaignMd).toMatch(/^id: \S+/m);
  });

  it('writes timeline/state.json with empty in_game_now and campaign_start', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const result = (await create({}, rootDir, 'State Campaign', '')) as {
      success: boolean;
      path?: string;
    };

    expect(result.success).toBe(true);

    const stateJson = JSON.parse(
      fs.readFileSync(path.join(result.path!, 'timeline', 'state.json'), 'utf-8'),
    );
    expect(stateJson).toEqual({ in_game_now: '', campaign_start: '' });
  });

  it('stamps the new campaign with LATEST_VERSION', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const result = (await create({}, rootDir, 'Versioned Campaign', '')) as {
      success: boolean;
      path?: string;
    };

    expect(result.success).toBe(true);
    expect(getCampaignVersion(result.path!)).toBe(LATEST_VERSION);
  });

  it('refuses to create a campaign whose folder already exists', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const first = (await create({}, rootDir, 'Duplicate', 'first time')) as {
      success: boolean;
      path?: string;
    };
    expect(first.success).toBe(true);

    const second = (await create({}, rootDir, 'Duplicate', 'second attempt')) as {
      success: boolean;
      error?: string;
    };
    expect(second.success).toBe(false);

    // Ensure the original campaign.md was not overwritten
    const campaignMd = fs.readFileSync(path.join(first.path!, 'campaign.md'), 'utf-8');
    expect(campaignMd).toContain('first time');
    expect(campaignMd).not.toContain('second attempt');
  });

  it('creates The Party note and sets it as the default reputation holder', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;

    const result = (await create({}, rootDir, 'Party Campaign', '')) as {
      success: boolean;
      path?: string;
    };
    expect(result.success).toBe(true);

    const partyPath = path.join(result.path!, 'notes', 'party', 'the-party.md');
    expect(fs.existsSync(partyPath)).toBe(true);
    const partyContent = fs.readFileSync(partyPath, 'utf-8');
    expect(partyContent).toContain('title: The Party');
    expect(partyContent).toContain('# The Party');
    expect(partyContent).toContain('## Members');
    expect(partyContent).toMatch(/^id: \S+/m);

    const idMatch = /^id: (\S+)/m.exec(partyContent);
    const partyId = idMatch?.[1];
    expect(partyId).toBeTruthy();
    expect(getRelationshipDefaults(result.path!).holder).toBe(partyId);
  });
});

describe('campaign:scan IPC handler', () => {
  it('the campaign list still shows other campaigns when one campaign.md is unreadable', async () => {
    const rootDir = makeTmpDir();
    const good = path.join(rootDir, 'good');
    const bad = path.join(rootDir, 'bad');
    fs.mkdirSync(good);
    fs.mkdirSync(bad);
    fs.writeFileSync(path.join(good, 'campaign.md'), '---\nid: ab12\nname: Good\n---\n');
    const badContent = '---js\n({ id: "x" })\n---\n';
    fs.writeFileSync(path.join(bad, 'campaign.md'), badContent);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const scan = handlers.get('campaign:scan')!;
    const result = (await scan({ sender: { send: vi.fn() } }, rootDir)) as {
      name: string;
    }[];

    expect(result.map((c) => c.name)).toEqual(['Good']);
    expect(fs.readFileSync(path.join(bad, 'campaign.md'), 'utf-8')).toBe(badContent);
  });

  it('campaign:scan still lists campaigns and writes missing ids', async () => {
    const rootDir = makeTmpDir();
    fs.mkdirSync(path.join(rootDir, 'zeta'));
    fs.mkdirSync(path.join(rootDir, 'alpha'));
    fs.mkdirSync(path.join(rootDir, 'not-a-campaign'));
    fs.writeFileSync(path.join(rootDir, 'stray.md'), 'x');
    fs.writeFileSync(path.join(rootDir, 'zeta', 'campaign.md'), '---\nid: ab12\nname: Zeta\n---\n');
    fs.writeFileSync(path.join(rootDir, 'alpha', 'campaign.md'), '---\nname: Alpha\n---\nBody\n');

    const scan = handlers.get('campaign:scan')!;
    const result = (await scan({}, rootDir)) as {
      id: string;
      name: string;
      folderName: string;
      path: string;
    }[];

    expect(result.map((c) => c.folderName)).toEqual(['alpha', 'zeta']);
    expect(result[1]).toMatchObject({
      id: 'ab12',
      name: 'Zeta',
      path: path.join(rootDir, 'zeta'),
    });
    expect(result[0].id).toBeTruthy();
    const written = fs.readFileSync(path.join(rootDir, 'alpha', 'campaign.md'), 'utf-8');
    expect(written).toContain(result[0].id);
    expect(written).toContain('Body');
    expect(await scan({}, path.join(rootDir, 'missing'))).toEqual([]);
  });
});

describe('shell:openExternal IPC handler', () => {
  it('the main-process openExternal handler refuses non-http(s)/mailto URLs', async () => {
    const { shell } = await import('electron');
    const open = handlers.get('shell:openExternal')!;

    expect(await open({}, 'file:///etc/passwd')).toBe(false);
    expect(await open({}, 'javascript:alert(1)')).toBe(false);
    expect(await open({}, 'notes/a.md')).toBe(false);
    expect(shell.openExternal).not.toHaveBeenCalled();

    expect(await open({}, 'https://example.com')).toBe(true);
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com');
  });
});

describe('text translated or kept English in the main process', () => {
  it('Creating a campaign that already exists reports a translated error', async () => {
    const rootDir = makeTmpDir();
    const create = handlers.get('campaign:create')!;
    await create({}, rootDir, 'My Campaign', '');
    restoreLanguage = await installPseudoLocale();

    const result = (await create({}, rootDir, 'My Campaign', '')) as {
      success: boolean;
      error?: string;
    };

    expect(result).toEqual({
      success: false,
      error: '⟦A campaign with this name already exists⟧',
    });
  });

  it('New campaign files and default folders are written in English in any language', async () => {
    const rootDir = makeTmpDir();
    restoreLanguage = await installPseudoLocale();

    const created = (await handlers.get('campaign:create')!(
      {},
      rootDir,
      'My Campaign',
      'About',
    )) as {
      path: string;
    };
    const notesDir = path.join(created.path, 'notes');
    await handlers.get('notes:ensureDirs')!({}, notesDir);

    const party = fs.readFileSync(path.join(notesDir, 'party', 'the-party.md'), 'utf-8');
    expect(party).toContain('# The Party');
    expect(party).toContain('- Member 4');
    const campaignMd = fs.readFileSync(path.join(created.path, 'campaign.md'), 'utf-8');
    const template = fs.readFileSync(path.join(created.path, 'templates', 'event.md'), 'utf-8');
    for (const content of [party, campaignMd, template]) {
      expect(content).not.toContain('⟦');
    }
    expect(fs.readdirSync(notesDir).sort()).toEqual([
      'factions',
      'locations',
      'npcs',
      'party',
      'player characters',
      'plots',
    ]);
  });
});
