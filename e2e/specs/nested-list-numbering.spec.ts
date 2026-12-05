import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, type TestInfo } from '@playwright/test';
import { launchApp, type AppHandle } from '../launch.js';
import { MAYOR_HALE, OLD_MARTA, noteEditor, openNote } from '../notes.js';

const FIXTURE = 'reputation';
// Covers the 2 s autosave debounce in src/renderer/notes/hooks/useSaveSync.ts.
const SAVE_WAIT_MS = 10_000;
// Issue #69: the list the keystrokes below must produce, restarting at 1 on each nested level.
const EXPECTED_LIST = `1. the first list item is numbered one
   1. This item is indented so it shows a 1
   2. then a 2
2. but this one is a 2 since it's de-indented again.
3. then a three
   1. then another 1, indented.
   2. and so on.`;
// Issue #68: Enter on the empty item leaves one blank line, so the next paragraph is not part of the list in CommonMark.
const EXPECTED_LIST_THEN_PARAGRAPH = `1. Fortify the north gate
2. Hire more watchmen

The council meets on Friday.`;

// Shift+Tab on the last item of a quoted list moves only that line.
const EXPECTED_QUOTED_LIST = `> something in quotes
> - list in quotes
>   - Indeted list in quotes
> - asf`;

let handle: AppHandle;

const noteFilePath = (note: { folder: string; file: string }): string =>
  path.join(handle.workspaceDir, FIXTURE, 'notes', note.folder, `${note.file}.md`);

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: FIXTURE,
    outputDir: 'e2e/output/nested-list-numbering',
  });
  await handle.openCampaign('Reputation Fixture');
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

test('Enter, Tab and Shift+Tab build a numbered list that restarts at 1 on each nested level', async () => {
  const { page } = handle;
  await openNote(handle, OLD_MARTA.folder, OLD_MARTA.file);
  await noteEditor(handle).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  await page.keyboard.type('1. the first list item is numbered one');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('This item is indented so it shows a 1');
  await handle.shot('nested-list-first-indent');

  await page.keyboard.press('Enter');
  await page.keyboard.type('then a 2');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type("but this one is a 2 since it's de-indented again.");
  await handle.shot('nested-list-outdented');

  await page.keyboard.press('Enter');
  await page.keyboard.type('then a three');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('then another 1, indented.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('and so on.');
  await handle.shot('nested-list-complete');

  const noteFile = noteFilePath(OLD_MARTA);
  await expect
    .poll(() => readFile(noteFile, 'utf8'), { timeout: SAVE_WAIT_MS })
    .toContain(EXPECTED_LIST);
});

test('Enter on the empty item after a list leaves a blank line before the next paragraph', async () => {
  const { page } = handle;
  await openNote(handle, MAYOR_HALE.folder, MAYOR_HALE.file);
  await noteEditor(handle).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  await page.keyboard.type('1. Fortify the north gate');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Hire more watchmen');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The council meets on Friday.');
  await handle.shot('list-then-paragraph');

  const noteFile = noteFilePath(MAYOR_HALE);
  await expect
    .poll(() => readFile(noteFile, 'utf8'), { timeout: SAVE_WAIT_MS })
    .toContain(EXPECTED_LIST_THEN_PARAGRAPH);
});

test('Shift+Tab on a nested item inside a quote saves only that line moved, and the screenshot shows every > of the quote', async () => {
  const { page } = handle;
  await openNote(handle, MAYOR_HALE.folder, MAYOR_HALE.file);
  await noteEditor(handle).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  await page.keyboard.type('> something in quotes');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- list in quotes');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Indeted list in quotes');
  await page.keyboard.press('Enter');
  await page.keyboard.type('asf');
  await page.keyboard.press('Shift+Tab');
  await handle.shot('quoted-list-outdented');

  const noteFile = noteFilePath(MAYOR_HALE);
  await expect
    .poll(() => readFile(noteFile, 'utf8'), { timeout: SAVE_WAIT_MS })
    .toContain(EXPECTED_QUOTED_LIST);
});
