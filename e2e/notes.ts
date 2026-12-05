import { expect, type Locator } from '@playwright/test';
import type { AppHandle } from './launch.js';

// e2e/fixtures/reputation/notes/npcs/old-marta.md: the note tree lists notes by file name.
export const OLD_MARTA = { folder: 'npcs', file: 'old-marta' } as const;

// e2e/fixtures/reputation/notes/npcs/mayor-hale.md: the note tree lists notes by file name.
export const MAYOR_HALE = { folder: 'npcs', file: 'mayor-hale' } as const;

/** The markdown editor's textbox in the notes view (not the event editor's or the timeline peek). */
export const noteEditor = (handle: AppHandle): Locator =>
  handle.page.getByTestId('notes-view').getByTestId('markdown-editor').getByRole('textbox');

/** Opens the notes view, reveals `folder` in the note tree and opens its `file` note. */
export async function openNote(handle: AppHandle, folder: string, file: string): Promise<void> {
  const { page } = handle;
  await handle.goToView('notes');
  const noteButton = page.getByRole('button', { name: file });
  // The sidebar restores and reveals open folders asynchronously after mounting, so re-check the
  // row's state before every click: a blind click could collapse a folder that just opened.
  await expect(async () => {
    if (!(await noteButton.isVisible())) {
      await page.getByText(`${folder}/`, { exact: true }).click();
    }
    await expect(noteButton).toBeVisible({ timeout: 1000 });
  }).toPass();
  await noteButton.click();
  // The editor remounts when the active note changes, so wait for the breadcrumb to name the note
  // just opened before returning; otherwise the previous note's editor still satisfies the check below.
  await expect(
    page.getByTestId('notes-view').getByText(`${file}.md`, { exact: true }),
  ).toBeVisible();
  await expect(noteEditor(handle)).toBeVisible();
}
