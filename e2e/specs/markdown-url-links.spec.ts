import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { launchApp, type AppHandle } from '../launch.js';
import { OLD_MARTA, noteEditor, openNote } from '../notes.js';

// CodeMirror's hoverTooltip default (no arrow, no offset) places the tooltip flush against the
// hovered character's box, so the only space between tooltip and link is the link span's inset
// from that box. Measured at 0 px in the app; ±1 px tolerance per e2e/AGENTS.md.
const MAX_TOOLTIP_GAP = 1;
// A link typed into a note by the tests.
const NOTE_LINK_LABEL = 'Guild charter';
const NOTE_LINK_URL = 'https://example.com/guild/charter';
const NOTE_LINK_TRAILING_TEXT = ' and more';
const NOTE_LINK_LINE = `[${NOTE_LINK_LABEL}](${NOTE_LINK_URL})${NOTE_LINK_TRAILING_TEXT}`;
// Arrow-lefts, after the trailing text, that put the caret strictly inside the link: one over the
// closing `)` and one more so it is not merely touching the link's edge.
const STEPS_INTO_LINK = 2;
// e2e/fixtures/reputation/timeline/4726-122-ev20-a-last-vigil.md: its body holds this link.
const EVENT_TITLE = 'A Last Vigil';
const EVENT_LINK_LABEL = 'vigil rota';
const EVENT_LINK_URL = 'https://example.com/vigil-rota';
// From src/renderer/shared/markdown-editor/extensions/markdown-link-tooltip.ts.
const MODIFIER = process.platform === 'darwin' ? 'Meta' : 'Control';
const HINT = process.platform === 'darwin' ? '⌘+click to open' : 'Ctrl+click to open';
const DIALOG_TITLE = 'Open link in your browser?';

let handle: AppHandle;

const dialog = (): Locator => handle.page.getByRole('dialog', { name: DIALOG_TITLE });
const tooltip = (): Locator => handle.page.getByRole('tooltip');
// The typed line is the only place its label and URL appear in the note.
const noteLink = (): Locator => noteEditor(handle).getByText(NOTE_LINK_LABEL);

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: 'reputation',
    outputDir: 'e2e/output/markdown-url-links',
  });
  await handle.openCampaign('Reputation Fixture');
  // Replace the main process's shell.openExternal so no browser launches; calls are recorded.
  await handle.app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { __openedUrls?: string[] }).__openedUrls = opened;
    shell.openExternal = async (url: string) => {
      opened.push(url);
    };
  });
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

async function openedUrls(): Promise<string[]> {
  return handle.app.evaluate(
    () => (globalThis as { __openedUrls?: string[] }).__openedUrls?.slice() ?? [],
  );
}

/** Opens a note and types the link on a fresh last line, leaving the caret after the line's text. */
async function typeNoteLink(): Promise<void> {
  await openNote(handle, OLD_MARTA.folder, OLD_MARTA.file);
  await noteEditor(handle).click();
  await handle.page.keyboard.press('Control+End');
  await handle.page.keyboard.press('Enter');
  await handle.page.keyboard.type(NOTE_LINK_LINE);
  await expect(noteLink()).toHaveCount(1);
}

/** Removes the typed line (its text and the line break before it). */
async function removeNoteLinkLine(): Promise<void> {
  await noteEditor(handle).focus();
  await handle.page.keyboard.press('Control+End');
  await handle.page.keyboard.press('Shift+Home');
  await handle.page.keyboard.press('Shift+ArrowLeft');
  await handle.page.keyboard.press('Backspace');
}

/** Vertical space between the tooltip and the note link; the tooltip is above or below it. */
async function tooltipGap(): Promise<number> {
  const [tip] = await handle.measure(tooltip());
  const [link] = await handle.measure(noteLink());
  const gapAbove = link.box.y - (tip.box.y + tip.box.height);
  const gapBelow = tip.box.y - (link.box.y + link.box.height);
  return Math.max(gapAbove, gapBelow);
}

test('hovering a link in a note shows its URL in a tooltip next to the link', async () => {
  await typeNoteLink();
  await noteLink().hover();
  await expect(tooltip()).toBeVisible();
  const [tipText] = await handle.measure(tooltip());
  expect(tipText.text).toContain(NOTE_LINK_URL);
  expect(tipText.text).toContain(HINT);
  // CodeMirror creates the tooltip off-screen and positions it on its next measure cycle, so wait
  // for it to land.
  await expect.poll(tooltipGap).toBeLessThanOrEqual(MAX_TOOLTIP_GAP);
  expect(await tooltipGap()).toBeGreaterThanOrEqual(0);
  await handle.shot('tooltip-over-note-link');
  await handle.page.mouse.move(1, 1);
  await removeNoteLinkLine();
});

test("a link's URL is hidden until the caret enters it", async () => {
  await typeNoteLink();
  // The caret is after the link, so the line shows the label only.
  const hidden = (await handle.measure(noteEditor(handle)))[0].text;
  expect(hidden).toContain(NOTE_LINK_LABEL);
  expect(hidden).not.toContain(NOTE_LINK_URL);
  await handle.shot('link-with-url-hidden');

  const caretStepsIntoLink = NOTE_LINK_TRAILING_TEXT.length + STEPS_INTO_LINK;
  for (let i = 0; i < caretStepsIntoLink; i++) await handle.page.keyboard.press('ArrowLeft');
  await expect(noteEditor(handle)).toContainText(NOTE_LINK_URL);
  const revealed = (await handle.measure(noteEditor(handle)))[0].text;
  expect(revealed).toContain(`[${NOTE_LINK_LABEL}](${NOTE_LINK_URL})`);
  await handle.shot('link-with-url-revealed');
  await removeNoteLinkLine();
});

test('Ctrl/Cmd+click on a link in a note shows the leave-app warning; Cancel closes it and opens nothing', async () => {
  await typeNoteLink();
  await noteLink().click({ modifiers: [MODIFIER] });
  await expect(dialog()).toBeVisible();
  await expect(dialog()).toContainText(DIALOG_TITLE);
  await expect(dialog()).toContainText(NOTE_LINK_URL);
  await handle.shot('leave-app-dialog');
  await dialog().getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog()).toHaveCount(0);
  expect(await openedUrls()).toEqual([]);
  await removeNoteLinkLine();
});

test('plain click on a link in an expanded event card shows the warning; Open link opens the URL', async () => {
  await handle.goToView('timeline');
  const card = handle.page.getByTestId('event-card').filter({ hasText: EVENT_TITLE });
  await card.click();
  const link = card.getByText(EVENT_LINK_LABEL);
  await expect(link).toBeVisible();
  await link.click();
  await expect(dialog()).toBeVisible();
  await expect(dialog()).toContainText(EVENT_LINK_URL);
  // The warning sits above the expanded card: the point under its centre belongs to the dialog.
  await handle.shot('leave-app-dialog-over-event-card');
  const [panel] = await handle.measure(dialog());
  const onTop = await handle.page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="dialog"]') != null,
    { x: panel.box.x + panel.box.width / 2, y: panel.box.y + panel.box.height / 2 },
  );
  expect(onTop).toBe(true);
  expect(await openedUrls()).toEqual([]);
  await dialog().getByRole('button', { name: 'Open link' }).click();
  await expect(dialog()).toHaveCount(0);
  await expect.poll(openedUrls).toEqual([EVENT_LINK_URL]);
});
