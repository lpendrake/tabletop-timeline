import { test, expect, type TestInfo } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { launchApp, type AppHandle } from '../launch.js';

test.skip(process.platform !== 'darwin', 'Only macOS keeps the app running with no windows');

const FIXTURE = 'reputation';
const CAMPAIGN = 'Reputation Fixture';
const NEW_NOTE_NAME = 'wandering-bard'; // the notes list shows file names

let handle: AppHandle;

test.beforeAll(async () => {
  handle = await launchApp({ fixture: FIXTURE, outputDir: 'e2e/output/mac-window-reopen' });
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

test('a campaign opened in a reopened window still sees files change on disk', async () => {
  // Cmd+W: close() is asynchronous, so wait until the window is gone before the Dock click.
  await handle.app.evaluate(
    ({ BrowserWindow }) =>
      new Promise<void>((resolve) => {
        const win = BrowserWindow.getAllWindows()[0];
        win.once('closed', () => resolve());
        win.close();
      }),
  );
  const reopened = handle.app.waitForEvent('window');
  await handle.app.evaluate(({ app }) => app.emit('activate'));
  await reopened;
  await handle.page.waitForLoadState('domcontentloaded');

  await handle.openCampaign(CAMPAIGN);
  await handle.goToView('notes');

  // The campaign has loaded, so the watcher's initial scan is done and sees this new file.
  writeFileSync(
    path.join(handle.workspaceDir, FIXTURE, 'notes', 'npcs', `${NEW_NOTE_NAME}.md`),
    `---\nid: wb01\ntitle: Wandering Bard\n---\n\n# Wandering Bard\n`,
  );

  await handle.page.getByRole('button', { name: /npcs\// }).click();
  await expect(handle.page.getByRole('button', { name: NEW_NOTE_NAME })).toBeVisible({
    timeout: 10_000,
  });
});
