import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { launchApp, type AppHandle } from '../launch.js';
import { noteEditor } from '../notes.js';

const TOLERANCE = 1;
const FIXTURE = 'reputation';
const CAMPAIGN = 'Reputation Fixture';
// e2e/fixtures/reputation/notes/factions/guilds/lantern-guild.md: the only note in a nested folder.
const LANTERN_QUERY = 'lantern';
const LANTERN_FILE = 'lantern-guild';
// e2e/fixtures/reputation/notes/: the top-level folders and notes the specs look for.
const NPCS = 'npcs';
const FACTIONS = 'factions';
const GUILDS = 'guilds';
const FACTIONS_GUILDS_KEY = 'factions/guilds';
// e2e/fixtures/reputation/notes/party/the-party.md: the only note in the party folder.
const PARTY = 'party';
const PARTY_FILE = 'the-party';
const PARTY_FILE_QUERY = 'the-par';
const RENAMED_FILE = 'lantern-hall';
const NPC_FILE = 'old-marta';
const FACTION_FILE = 'iron-circle';
// Short enough that the lantern-guild row starts below the sidebar's visible area when its folders open.
const SHORT_WINDOW = { width: 1000, height: 200 };
// The sidebar writes the open folders to settings.json after this long (OPEN_FOLDERS_SAVE_DELAY_MS
// in src/renderer/notes/open-folders-settings.ts); e2e cannot import src.
const SAVE_WAIT_MS = 5_000;
// More than the note tree's full scroll height, so one wheel turn reaches the top.
const WHEEL_TO_TOP_PX = -2_000;

let handle: AppHandle;
const pageErrors: string[] = [];

const notesView = (): Locator => handle.page.getByTestId('notes-view');
const sidebar = (): Locator => handle.page.getByRole('complementary');
const sidebarTree = (): Locator => handle.page.getByTestId('notes-sidebar-tree');
const filterBox = (): Locator => sidebar().getByPlaceholder('filter notes…');
const folderRow = (name: string): Locator =>
  sidebar().getByRole('button', { name: new RegExp(`^[▸▾] ${name}/`) });
const fileRow = (name: string): Locator => sidebar().getByRole('button', { name, exact: true });
const openTabs = (): Locator => handle.page.getByTestId('notes-tab');
const tab = (name: string): Locator => openTabs().filter({ hasText: name });

/**
 * Opens the notes view and waits for it to finish opening its open note. Coming from another
 * view, the notes view mounts afresh and loads that note asynchronously; its editor takes focus
 * once it has, so the next step's keystrokes would otherwise go into the note. Already on the
 * notes view, nothing remounts and focus stays where it is.
 */
async function goToNotes(): Promise<void> {
  const mountsAfresh = (await notesView().count()) === 0;
  await handle.goToView('notes');
  if (mountsAfresh && (await openTabs().count()) > 0) {
    await expect(noteEditor(handle)).toBeFocused();
  }
}

/** Scrolls the note tree to the top with the mouse wheel. */
async function scrollTreeToTop(): Promise<void> {
  await sidebarTree().hover();
  await handle.page.mouse.wheel(0, WHEEL_TO_TOP_PX);
  await expect.poll(async () => (await handle.measure(sidebarTree()))[0].scroll.scrollTop).toBe(0);
}

/**
 * Gets a folder into the wanted state. The sidebar restores and reveals open folders
 * asynchronously, so the state is re-checked before every click instead of clicking once.
 */
async function setFolderOpen(row: Locator, probe: Locator, open: boolean): Promise<void> {
  await expect(async () => {
    if ((await probe.count()) > 0 !== open) await row.click();
    await expect(probe).toHaveCount(open ? 1 : 0, { timeout: 1000 });
  }).toPass();
}

/** Nested folders only show when their top-level folder is open. */
async function collapseNestedAndTop(): Promise<void> {
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), true);
  await setFolderOpen(folderRow(GUILDS), fileRow(LANTERN_FILE), false);
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), false);
}

function settingsOpenFolders(): string[] {
  const file = path.join(handle.workspaceDir, FIXTURE, 'settings.json');
  const settings = JSON.parse(readFileSync(file, 'utf8')) as { notesOpenFolders?: string[] };
  return settings.notesOpenFolders ?? [];
}

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: FIXTURE,
    outputDir: 'e2e/output/sidebar-folder-expansion',
    size: SHORT_WINDOW,
  });
  handle.page.on('pageerror', (error) => pageErrors.push(String(error)));
  await handle.openCampaign(CAMPAIGN);
});

test.afterAll(async () => {
  await handle?.close();
});

test.beforeEach(async () => {
  await goToNotes();
  await filterBox().fill('');
});

test.afterEach(async ({}, testInfo: TestInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  try {
    await handle.failureShot(testInfo);
  } catch (error) {
    console.warn(`Could not take the failure screenshot for "${testInfo.title}":`, error);
  }
});

test('filtering reveals a match inside a collapsed nested folder', async () => {
  await collapseNestedAndTop();
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);
  await handle.shot('before-filter');

  await filterBox().fill(LANTERN_QUERY);

  await expect(folderRow(FACTIONS)).toBeVisible();
  await expect(folderRow(GUILDS)).toBeVisible();
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await handle.shot('filter-reveals-nested-match');
});

test('filtering hides top-level folders without matches', async () => {
  await filterBox().fill(LANTERN_QUERY);

  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await expect(folderRow(NPCS)).toHaveCount(0);
  await expect(fileRow(FACTION_FILE)).toHaveCount(0);
});

test("searching a folder's name shows its notes, which are not highlighted", async () => {
  await collapseNestedAndTop();
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);

  // "guilds" is only in the folder's name: the note inside is lantern-guild.
  await filterBox().fill(GUILDS);

  await expect(folderRow(FACTIONS)).toBeVisible();
  await expect(folderRow(GUILDS).getByRole('mark')).toHaveText(GUILDS);
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await expect(fileRow(LANTERN_FILE).getByRole('mark')).toHaveCount(0);
  await expect(folderRow(NPCS)).toHaveCount(0);
  await handle.shot('folder-name-search-shows-notes');
});

test("searching a note's name shows it inside its folder", async () => {
  await setFolderOpen(folderRow(PARTY), fileRow(PARTY_FILE), false);

  await filterBox().fill(PARTY_FILE_QUERY);

  await expect(folderRow(PARTY)).toBeVisible();
  await expect(fileRow(PARTY_FILE)).toBeVisible();
  await expect(folderRow(NPCS)).toHaveCount(0);
});

test('matching text is highlighted in note and folder rows', async () => {
  await filterBox().fill(PARTY);

  await expect(fileRow(PARTY_FILE).getByRole('mark')).toHaveText(PARTY);
  await expect(folderRow(PARTY).getByRole('mark')).toHaveText(PARTY);
  await handle.shot('matches-highlighted');
});

test('clearing the filter removes the highlights', async () => {
  await filterBox().fill(PARTY);
  await expect(sidebar().getByRole('mark').first()).toBeVisible();

  await filterBox().fill('');

  await expect(sidebar().getByRole('mark')).toHaveCount(0);
  await expect(folderRow(PARTY)).toBeVisible();
});

test('clearing the filter restores the previous folder state', async () => {
  await collapseNestedAndTop();
  await setFolderOpen(folderRow(NPCS), fileRow(NPC_FILE), true);

  await filterBox().fill(LANTERN_QUERY);
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await filterBox().fill('');

  await expect(folderRow(NPCS)).toBeVisible();
  await expect(fileRow(NPC_FILE)).toBeVisible();
  await expect(folderRow(FACTIONS)).toBeVisible();
  await expect(fileRow(FACTION_FILE)).toHaveCount(0);
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);
  await handle.shot('filter-cleared');
});

test("folder rows don't toggle while filtering", async () => {
  await collapseNestedAndTop();

  await filterBox().fill(LANTERN_QUERY);
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await folderRow(FACTIONS).click();
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await folderRow(GUILDS).click();
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await filterBox().fill('');

  await expect(folderRow(FACTIONS)).toBeVisible();
  await expect(fileRow(FACTION_FILE)).toHaveCount(0);
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);
});

test('opening a match keeps its folders expanded after the filter is cleared', async () => {
  // Clicks in earlier tests can leave the short tree scrolled; the shot starts from the top.
  await scrollTreeToTop();
  await collapseNestedAndTop();

  await filterBox().fill(LANTERN_QUERY);
  await fileRow(LANTERN_FILE).click();
  // The note loads asynchronously and its editor takes focus once it has. Clear the filter after
  // that, or the editor can take focus partway through and receive the clearing keystroke.
  await expect(noteEditor(handle)).toBeFocused();
  await filterBox().fill('');

  await expect(filterBox()).toHaveValue('');
  await expect(filterBox()).toBeFocused();
  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await expect(fileRow(LANTERN_FILE)).toHaveAttribute('aria-current', 'page');
  await handle.shot('match-opened-filter-cleared');
});

test('returning to the notes view reveals and highlights the open file', async () => {
  await setFolderOpen(folderRow(NPCS), fileRow(NPC_FILE), true);
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), true);
  await setFolderOpen(folderRow(GUILDS), fileRow(LANTERN_FILE), true);
  await fileRow(LANTERN_FILE).click();
  await expect(fileRow(LANTERN_FILE)).toHaveAttribute('aria-current', 'page');
  await folderRow(FACTIONS).click();
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);

  await handle.goToView('timeline');
  await goToNotes();

  const row = fileRow(LANTERN_FILE);
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute('aria-current', 'page');
  const [treeBox] = await handle.measure(sidebarTree());
  const [rowBox] = await handle.measure(row);
  expect(treeBox.scroll.scrollHeight).toBeGreaterThan(treeBox.scroll.clientHeight);
  expect(treeBox.scroll.scrollTop).toBeGreaterThan(0);
  expect(rowBox.box.y).toBeGreaterThanOrEqual(treeBox.box.y - TOLERANCE);
  expect(rowBox.box.y + rowBox.box.height).toBeLessThanOrEqual(
    treeBox.box.y + treeBox.box.height + TOLERANCE,
  );
  await handle.shot('returned-to-notes-view');
});

test('folders the user opened are remembered across view switches', async () => {
  await setFolderOpen(folderRow(NPCS), fileRow(NPC_FILE), true);

  await handle.goToView('timeline');
  await goToNotes();

  await expect(fileRow(NPC_FILE)).toBeVisible();
  await handle.shot('folders-remembered');
});

test('switching tabs reveals the newly active file', async () => {
  await setFolderOpen(folderRow(NPCS), fileRow(NPC_FILE), true);
  await fileRow(NPC_FILE).click();
  await expect(fileRow(NPC_FILE)).toHaveAttribute('aria-current', 'page');
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), true);
  await setFolderOpen(folderRow(GUILDS), fileRow(LANTERN_FILE), true);
  await fileRow(LANTERN_FILE).click();
  await expect(fileRow(LANTERN_FILE)).toHaveAttribute('aria-current', 'page');

  await collapseNestedAndTop();
  await setFolderOpen(folderRow(NPCS), fileRow(NPC_FILE), false);
  await expect(fileRow(NPC_FILE)).toHaveCount(0);
  await tab(NPC_FILE).click();
  await expect(fileRow(NPC_FILE)).toBeVisible();
  await expect(fileRow(NPC_FILE)).toHaveAttribute('aria-current', 'page');

  await collapseNestedAndTop();
  await expect(fileRow(LANTERN_FILE)).toHaveCount(0);
  await tab(LANTERN_FILE).click();

  await expect(fileRow(LANTERN_FILE)).toBeVisible();
  await expect(fileRow(LANTERN_FILE)).toHaveAttribute('aria-current', 'page');
  await handle.shot('tab-switch-reveals-file');
});

test("renaming a folder's only note outside the app keeps the folder open", async () => {
  const guildsDir = path.join(handle.workspaceDir, FIXTURE, 'notes', FACTIONS, GUILDS);
  const openGuilds = sidebar().getByRole('button', { name: new RegExp(`^▾ ${GUILDS}/`) });
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), true);
  await setFolderOpen(folderRow(GUILDS), fileRow(LANTERN_FILE), true);

  await rename(
    path.join(guildsDir, `${LANTERN_FILE}.md`),
    path.join(guildsDir, `${RENAMED_FILE}.md`),
  );
  try {
    await expect(fileRow(RENAMED_FILE)).toBeVisible();
    await expect(openGuilds).toBeVisible();
    await handle.shot('renamed-only-note-folder-stays-open');

    await handle.goToView('timeline');
    await goToNotes();

    await expect(openGuilds).toBeVisible();
    await expect(fileRow(RENAMED_FILE)).toBeVisible();
  } finally {
    await rename(
      path.join(guildsDir, `${RENAMED_FILE}.md`),
      path.join(guildsDir, `${LANTERN_FILE}.md`),
    );
    await expect(fileRow(LANTERN_FILE)).toBeVisible();
  }
});

// Runs last: it deletes the guilds folder from the fixture copy.
test('a folder deleted outside the app is forgotten at the next mount without errors', async () => {
  await setFolderOpen(folderRow(FACTIONS), fileRow(FACTION_FILE), true);
  await setFolderOpen(folderRow(GUILDS), fileRow(LANTERN_FILE), true);
  await expect.poll(settingsOpenFolders, { timeout: SAVE_WAIT_MS }).toContain(FACTIONS_GUILDS_KEY);
  const errorsBefore = pageErrors.length;

  await rm(path.join(handle.workspaceDir, FIXTURE, 'notes', FACTIONS, GUILDS), {
    recursive: true,
  });
  await expect(folderRow(GUILDS)).toHaveCount(0);

  await handle.goToView('timeline');
  await goToNotes();

  await expect
    .poll(settingsOpenFolders, { timeout: SAVE_WAIT_MS })
    .not.toContain(FACTIONS_GUILDS_KEY);
  expect(settingsOpenFolders()).toContain(FACTIONS);
  await expect(folderRow(FACTIONS)).toBeVisible();
  await expect(fileRow(FACTION_FILE)).toBeVisible();
  await expect(folderRow(GUILDS)).toHaveCount(0);
  expect(pageErrors.slice(errorsBefore)).toEqual([]);
  await handle.shot('deleted-folder-forgotten');
});
