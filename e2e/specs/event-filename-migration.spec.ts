import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { launchApp, type AppHandle } from '../launch.js';

// Issue #321: event file names are <date>[T<time>]-<id>-<title-slug>.md, and opening a campaign
// from before that renames its event files. e2e/fixtures/old-filenames/ is such a campaign.
const FIXTURE = 'old-filenames';
const CAMPAIGN = 'Old Filenames Fixture';
// The migration that renames event files takes a campaign to version 4.
const MIGRATED_VERSION = 4;
// The fixture's two "First Contract" events share a title and a day; ev02 is at 14:30.
const SAME_TITLE = 'First Contract';
const RENAMED = ['4725-132-ev01-first-contract.md', '4725-132T143000-ev02-first-contract.md'];
// The fixture's third event has no id; the migration gives it a 4-character one.
const NO_ID_TITLE = 'No Id Yet';
const NEW_ID_FILE = /^4725-140-([a-z0-9]{4})-no-id-yet\.md$/;
const OLD_NAMES = [
  '4725-132-first-contract.md',
  '4725-132T143000-first-contract.md',
  '4725-140-no-id-yet.md',
];
const EDITED_LINE = 'Edited after the migration.';

let handle: AppHandle;

const timelineDir = (): string => path.join(handle.workspaceDir, FIXTURE, 'timeline');
const eventFiles = (): string[] =>
  readdirSync(timelineDir())
    .filter((f) => f.endsWith('.md'))
    .sort();
const eventModal = (): Locator => handle.page.getByTestId('event-editor-modal');
const editorText = (): Locator => eventModal().getByTestId('markdown-editor').getByRole('textbox');
const card = (title: string): Locator =>
  handle.page.getByTestId('event-card').filter({ hasText: title });

test.beforeAll(async () => {
  handle = await launchApp({ fixture: FIXTURE, outputDir: 'e2e/output/event-filename-migration' });
  await handle.openCampaign(CAMPAIGN);
  await handle.goToView('timeline');
});

test.afterAll(async () => {
  await handle?.close();
});

test.afterEach(async ({}, testInfo: TestInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  try {
    await handle.failureShot(testInfo);
  } catch (error) {
    console.warn(`Could not take the failure screenshot for "${testInfo.title}":`, error);
  }
});

/** Opens the event editor on the given card, waiting for its editor to show. */
async function openEditor(target: Locator): Promise<void> {
  await target.click();
  await target.getByRole('button', { name: 'Edit' }).click();
  await expect(eventModal()).toBeVisible();
  await expect(editorText()).toBeVisible();
}

/** Saves with Ctrl+Enter; the modal closes only when the save succeeds without a conflict. */
async function saveAndClose(): Promise<void> {
  await handle.page.keyboard.press('Control+Enter');
  await expect(eventModal()).toHaveCount(0);
}

test('opening an old campaign puts each event id in its event file name', async () => {
  const files = eventFiles();
  expect(files).toHaveLength(3);
  expect(files.slice(0, 2)).toEqual(RENAMED);
  const newId = NEW_ID_FILE.exec(files[2])?.[1];
  expect(newId, `${files[2]} should carry a new id`).toBeDefined();
  expect(readFileSync(path.join(timelineDir(), files[2]), 'utf-8')).toContain(`id: ${newId}`);
  for (const old of OLD_NAMES) expect(files).not.toContain(old);

  const settings = JSON.parse(
    readFileSync(path.join(handle.workspaceDir, FIXTURE, 'settings.json'), 'utf-8'),
  );
  expect(settings.version).toBe(MIGRATED_VERSION);

  await expect(card(SAME_TITLE)).toHaveCount(2);
  await expect(card(NO_ID_TITLE)).toHaveCount(1);
  await handle.shot('migrated-timeline');
});

test('an event renamed to a title another event has saves again without a conflict', async () => {
  await openEditor(card(NO_ID_TITLE));
  await editorText().click();
  await handle.page.keyboard.press('ControlOrMeta+Home');
  await handle.page.keyboard.press('Shift+End');
  await handle.page.keyboard.type(`# ${SAME_TITLE}`);
  await saveAndClose();

  await expect(card(SAME_TITLE)).toHaveCount(3);
  const renamed = eventFiles().filter((f) => f.startsWith('4725-140-'));
  expect(renamed).toHaveLength(1);
  expect(renamed[0]).toMatch(/^4725-140-[a-z0-9]{4}-first-contract\.md$/);

  // Saving the renamed event again must not report that its file changed on disk.
  await openEditor(card(SAME_TITLE).last());
  await editorText().click();
  await handle.page.keyboard.press('ControlOrMeta+End');
  await handle.page.keyboard.press('Enter');
  await handle.page.keyboard.type(EDITED_LINE);
  await saveAndClose();

  const edited = eventFiles().filter((f) =>
    readFileSync(path.join(timelineDir(), f), 'utf-8').includes(EDITED_LINE),
  );
  expect(edited).toEqual(renamed);
  expect(eventFiles()).toHaveLength(3);
});
