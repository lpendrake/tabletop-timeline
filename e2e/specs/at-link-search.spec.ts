import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { launchApp, type AppHandle } from '../launch.js';

const TOLERANCE = 1;
// e2e/fixtures/reputation/notes/npcs/old-marta.md: the note tree lists notes by file name.
const NOTE_FILE = 'old-marta';
// e2e/fixtures/reputation/timeline/4726-122-a-last-vigil.md: the event whose editor test 4 opens.
const EVENT_TITLE = 'A Last Vigil';
// e2e/fixtures/reputation/notes/npcs/quill-the-scribe.md: the only linkable item matching QUILL_QUERY.
const QUILL_TITLE = 'Quill the Scribe';
const QUILL_ID = 'qs01';
const QUILL_QUERY = 'quill the';
// e2e/fixtures/reputation/notes/npcs/tamsin-reeve.md: a note title that matches TAMSIN_QUERY.
const TAMSIN_QUERY = 'tam';
// Issue #269: a `/` after text containing an `@` still opens the editor's `/` menu.
const EMAIL_ADDRESS = 'me@example.com';
const EMAIL_LINE = `${EMAIL_ADDRESS} /`;
// Issue #269: the link search shows 5 rows at once; the rest scrolls.
const VISIBLE_ROWS = 5;
// Issue #269: the search box is labelled by the shared context menu; the popup shows `@` before it.
const SEARCH_BOX_LABEL = 'Search menu';
const AT_PREFIX = '@';
// The popup keeps this far from the window edge and this far from the caret line; from
// src/renderer/shared/context-menu/caret-position.ts (EDGE_MARGIN, GAP). e2e cannot import src.
const EDGE_MARGIN = 8;
const GAP = 2;
// Safety stop for the loop that adds lines (the window is 600 px high, a line about 26 px).
const MAX_EXTRA_LINES = 40;

let handle: AppHandle;

// The editor being typed into: the notes editor, or the one inside the event editor modal (the
// timeline keeps a read-only peek editor mounted beside it).
let editorScope: 'notes' | 'event-modal' = 'notes';
const editorText = (): Locator =>
  (editorScope === 'event-modal'
    ? handle.page.getByTestId('event-editor-modal')
    : handle.page.getByTestId('notes-view')
  )
    .getByTestId('markdown-editor')
    .getByRole('textbox');
const menu = (): Locator => handle.page.getByRole('menu');
const eventModal = (): Locator => handle.page.getByTestId('event-editor-modal');

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: 'reputation',
    outputDir: 'e2e/output/at-link-search',
  });
  await handle.openCampaign('Reputation Fixture');
});

test.afterAll(async () => {
  await handle?.close();
});

// A failed test can leave a menu or the event editor modal open; start every test clean.
test.beforeEach(async () => {
  for (let presses = 0; presses < 3 && (await menu().count()) > 0; presses++) {
    await handle.page.keyboard.press('Escape');
  }
  if ((await eventModal().count()) > 0) {
    await eventModal().getByRole('button', { name: 'Close' }).click();
    await expect(eventModal()).toHaveCount(0);
  }
});

test.afterEach(async ({}, testInfo: TestInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  try {
    await handle.failureShot(testInfo);
  } catch (error) {
    console.warn(`Could not take the failure screenshot for "${testInfo.title}":`, error);
  }
});

async function openNote(): Promise<void> {
  const { page } = handle;
  editorScope = 'notes';
  await handle.goToView('notes');
  const noteButton = page.getByRole('button', { name: NOTE_FILE });
  // The sidebar restores and reveals open folders asynchronously after mounting, so re-check the
  // row's state before every click: a blind click could collapse a folder that just opened.
  await expect(async () => {
    if (!(await noteButton.isVisible())) {
      await page.getByText('npcs/', { exact: true }).click();
    }
    await expect(noteButton).toBeVisible({ timeout: 1000 });
  }).toPass();
  await noteButton.click();
  await expect(editorText()).toBeVisible();
}

async function openEventEditor(): Promise<void> {
  editorScope = 'event-modal';
  await handle.goToView('timeline');
  const card = handle.page.getByTestId('event-card').filter({ hasText: EVENT_TITLE });
  await card.click();
  await card.getByRole('button', { name: 'Edit' }).click();
  await expect(eventModal()).toBeVisible();
  await expect(editorText()).toBeVisible();
}

/** Puts the caret on a fresh empty line at the end of the document. */
async function startFreshLine(): Promise<void> {
  await editorText().click();
  await handle.page.keyboard.press('Control+End');
  await handle.page.keyboard.press('Enter');
}

/**
 * Deletes the fresh line (its text and the line break before it, whether or not it is empty) so
 * the document is as it was. The fresh line is always the last one.
 */
async function clearFreshLine(): Promise<void> {
  await editorText().focus();
  await handle.page.keyboard.press('Control+End');
  await handle.page.keyboard.press('Shift+Home');
  await handle.page.keyboard.press('Shift+ArrowLeft');
  await handle.page.keyboard.press('Backspace');
}

/** The text the editor shows, read from its content element: includes link-label widget text. */
async function editorVisibleText(): Promise<string> {
  return editorText().evaluate((el) => el.textContent ?? '');
}

/**
 * Top and bottom of the drawn caret (the text line being typed on), in viewport coordinates.
 * Read before pressing `@`: once the popup is open, focus is in its search box and CodeMirror
 * hides the caret.
 */
async function readCaretLine(): Promise<{ top: number; bottom: number }> {
  // The drawn caret is read by class, scoped to the editor under test: a selection rect on an
  // empty line is zero-size.
  return editorText()
    .locator('xpath=ancestor::*[@data-testid="markdown-editor"]')
    .evaluate((host) => {
      const caret = host.querySelector('.cm-cursor');
      if (!caret) throw new Error('no drawn caret');
      if (getComputedStyle(caret).display === 'none') throw new Error('the caret is not displayed');
      const { top, bottom, height } = caret.getBoundingClientRect();
      if (height === 0) throw new Error('the caret has no height');
      return { top, bottom };
    });
}

/** The caret line once CodeMirror has finished redrawing it (the drawn caret trails the keystroke). */
async function caretLine(): Promise<{ top: number; bottom: number }> {
  let line = await readCaretLine();
  for (let attempt = 0; attempt < 20; attempt++) {
    await handle.page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const next = await readCaretLine();
    if (next.top === line.top && next.bottom === line.bottom) return next;
    line = next;
  }
  throw new Error('the caret kept moving');
}

/** Opens the link search with `@`, takes a measurement of the popup, and closes it with nothing typed. */
async function popupHeight(): Promise<number> {
  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  const [popup] = await handle.measure(menu());
  await handle.page.keyboard.press('Backspace');
  await expect(menu()).toHaveCount(0);
  return popup.box.height;
}

/**
 * Presses Enter until one more line would no longer leave room for a popup of `height` below it.
 * Returns the lines added; the caret is left on the lowest line where the popup still fits below.
 */
async function moveToLowestLineWithRoomBelow(height: number): Promise<number> {
  const lastFittingBottom = handle.size.height - EDGE_MARGIN - height - GAP;
  let lines = 0;
  while (lines < MAX_EXTRA_LINES) {
    await handle.page.keyboard.press('Enter');
    if ((await caretLine()).bottom > lastFittingBottom) {
      await handle.page.keyboard.press('Backspace');
      return lines;
    }
    lines++;
  }
  throw new Error(`the window still had room below after ${MAX_EXTRA_LINES} lines`);
}

/** Removes `lines` extra lines and the fresh line. */
async function removeExtraLines(lines: number): Promise<void> {
  for (let i = 0; i < lines; i++) await handle.page.keyboard.press('Backspace');
  await clearFreshLine();
}

test('typing @ in a note opens the link search below the caret without adding @ to the text', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();
  const before = await editorVisibleText();
  const line = await caretLine();

  await handle.page.keyboard.type('@');
  await expect(menu()).toBeVisible();
  await expect(menu().getByRole('menuitem', { name: QUILL_TITLE })).toBeVisible();
  await handle.shot('at-popup-note');

  const searchBox = menu().getByRole('textbox', { name: SEARCH_BOX_LABEL });
  await expect(searchBox).toBeVisible();
  await expect(searchBox).toBeFocused();
  await expect(menu().getByText(AT_PREFIX, { exact: true })).toBeVisible();

  // The rows' shared container is the scrolling list; its height is that of 5 rows.
  const rows = menu().getByRole('menuitem');
  const [firstRow] = await handle.measure(rows.first());
  const [list] = await handle.measure(menu().getByTestId('context-menu-list'));
  expect(
    Math.abs(list.box.height - VISIBLE_ROWS * firstRow.box.height),
    `list height ${list.box.height} vs ${VISIBLE_ROWS} x row height ${firstRow.box.height}`,
  ).toBeLessThanOrEqual(TOLERANCE);
  expect(list.scroll.scrollHeight).toBeGreaterThan(list.scroll.clientHeight);

  const [popup] = await handle.measure(menu());
  expect(
    popup.box.y,
    `popup top ${popup.box.y} vs caret line bottom ${line.bottom}`,
  ).toBeGreaterThanOrEqual(line.bottom - TOLERANCE);
  expect(
    popup.box.y + popup.box.height,
    `popup bottom ${popup.box.y + popup.box.height} vs window height ${handle.size.height}`,
  ).toBeLessThanOrEqual(handle.size.height + TOLERANCE);
  expect(await editorVisibleText()).toBe(before);

  await handle.page.keyboard.press('Backspace');
  await expect(menu()).toHaveCount(0);
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
});

test('the link search opens below the line whenever it fits', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();
  const height = await popupHeight();
  const lines = await moveToLowestLineWithRoomBelow(height);
  const line = await caretLine();
  const before = await editorVisibleText();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  await expect(menu().getByRole('textbox', { name: SEARCH_BOX_LABEL })).toBeFocused();
  await handle.shot('at-popup-low-caret');

  const [popup] = await handle.measure(menu());
  expect(
    popup.box.y,
    `popup top ${popup.box.y} vs caret line bottom ${line.bottom}`,
  ).toBeGreaterThanOrEqual(line.bottom - TOLERANCE);
  expect(
    popup.box.y + popup.box.height,
    `popup bottom ${popup.box.y + popup.box.height} vs window height ${handle.size.height}`,
  ).toBeLessThanOrEqual(handle.size.height + TOLERANCE);
  expect(await editorVisibleText()).toBe(before);

  await handle.page.keyboard.press('Backspace');
  await expect(menu()).toHaveCount(0);
  await removeExtraLines(lines);
  expect(await editorVisibleText()).toBe(original);
});

test('on the last lines of the window the link search opens above the line instead', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();
  const height = await popupHeight();
  let lines = await moveToLowestLineWithRoomBelow(height);
  // One line lower, the popup no longer fits below.
  await handle.page.keyboard.press('Enter');
  lines++;
  const line = await caretLine();
  const before = await editorVisibleText();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  await handle.shot('at-popup-flipped-above');

  const [popup] = await handle.measure(menu());
  const popupBottom = popup.box.y + popup.box.height;
  expect(
    popupBottom,
    `popup bottom ${popupBottom} vs caret line top ${line.top}`,
  ).toBeLessThanOrEqual(line.top + TOLERANCE);
  expect(
    Math.abs(popupBottom - (line.top - GAP)),
    `popup bottom ${popupBottom} vs ${GAP} px above the caret line top ${line.top}`,
  ).toBeLessThanOrEqual(TOLERANCE);
  expect(popup.box.y).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(await editorVisibleText()).toBe(before);

  await handle.page.keyboard.press('Backspace');
  await expect(menu()).toHaveCount(0);
  await removeExtraLines(lines);
  expect(await editorVisibleText()).toBe(original);
});

test('typing a name filters the list and Enter inserts a link to that note', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  const allCount = await menu().getByRole('menuitem').count();
  expect(allCount).toBeGreaterThan(1);

  await handle.page.keyboard.type(QUILL_QUERY);
  await expect(menu().getByRole('menuitem')).toHaveCount(1);
  await expect(menu().getByRole('menuitem', { name: QUILL_TITLE })).toBeVisible();
  await handle.shot('at-popup-filtered');

  await handle.page.keyboard.press('Enter');
  await expect(menu()).toHaveCount(0);
  expect(await editorVisibleText()).toContain(`[[${QUILL_ID}]]`);
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
});

test('Escape leaves @ and the typed text with only the typed text selected', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  await handle.page.keyboard.type(TAMSIN_QUERY);
  await expect(menu().getByRole('menuitem')).not.toHaveCount(0);
  await handle.page.keyboard.press('Escape');

  await expect(menu()).toHaveCount(0);
  expect(await editorVisibleText()).toContain(`@${TAMSIN_QUERY}`);
  const selected = await handle.page.evaluate(() => window.getSelection()?.toString() ?? '');
  expect(selected).toBe(TAMSIN_QUERY);
  await handle.shot('at-escape-selected');

  await handle.page.keyboard.press('Backspace');
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
});

test('in the event editor the link search draws above the modal and Escape keeps the modal open', async () => {
  await openEventEditor();
  const original = await editorVisibleText();
  await startFreshLine();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  await handle.shot('at-popup-event-editor');

  const [popup] = await handle.measure(menu());
  const hit = await handle.page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return !!element?.closest('[role="menu"]');
    },
    { x: popup.box.x + popup.box.width / 2, y: popup.box.y + popup.box.height / 2 },
  );
  expect(hit, 'the popup centre is covered by something other than the popup').toBe(true);

  await handle.page.keyboard.press('Escape');
  await expect(menu()).toHaveCount(0);
  await expect(eventModal()).toBeVisible();

  await handle.page.keyboard.press('Backspace');
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
  await handle.page.getByRole('button', { name: 'Close' }).click();
  await expect(eventModal()).toHaveCount(0);
});

test('an email address earlier on the line does not stop / opening the editor menu', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();

  await handle.page.keyboard.type(EMAIL_LINE);
  await expect(menu()).toBeVisible();
  await expect(menu().getByRole('menuitem', { name: 'Formatting' })).toBeVisible();
  expect(await editorVisibleText()).toContain(EMAIL_ADDRESS);
  await handle.shot('slash-menu-after-email');

  await handle.page.keyboard.press('Escape');
  await expect(menu()).toHaveCount(0);
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
});

// Issue #269: the mouse hovers row 2 (index 1), then ArrowDown is pressed 5 times.
const HOVERED_ROW = 1;
const ARROW_PRESSES = 5;

/** Computed background of every row in the open popup, in list order. */
async function rowBackgrounds(): Promise<string[]> {
  return menu()
    .getByRole('menuitem')
    .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).backgroundColor));
}

/** Indexes of the rows painted differently from the rest (the unhighlighted rows share one colour). */
function paintedIndexes(backgrounds: string[]): number[] {
  const counts = new Map<string, number>();
  for (const colour of backgrounds) counts.set(colour, (counts.get(colour) ?? 0) + 1);
  const [plain] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return backgrounds.flatMap((colour, index) => (colour === plain ? [] : [index]));
}

/** Moves the real mouse to the middle of row `index`; returns where the pointer now rests. */
async function moveMouseOntoRow(index: number): Promise<{ x: number; y: number }> {
  const box = await menu().getByRole('menuitem').nth(index).boundingBox();
  if (!box) throw new Error(`row ${index} has no box`);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await handle.page.mouse.move(point.x, point.y);
  return point;
}

test('the mouse and the arrow keys share one highlight in the link search', async () => {
  await openNote();
  const original = await editorVisibleText();
  await startFreshLine();

  await handle.page.keyboard.press('@');
  await expect(menu()).toBeVisible();
  const rows = menu().getByRole('menuitem');
  expect(await rows.count()).toBeGreaterThan(HOVERED_ROW + ARROW_PRESSES + 1);
  const arrowedIndex = HOVERED_ROW + ARROW_PRESSES;

  // The mouse takes the highlight; the arrow keys continue from that row and scroll the list.
  const pointer = await moveMouseOntoRow(HOVERED_ROW);
  await expect.poll(async () => paintedIndexes(await rowBackgrounds())).toEqual([HOVERED_ROW]);
  for (let i = 0; i < ARROW_PRESSES; i++) await handle.page.keyboard.press('ArrowDown');
  await expect.poll(async () => paintedIndexes(await rowBackgrounds())).toEqual([arrowedIndex]);
  // Rows scrolled under the unmoved pointer: wait until the browser has hovered the row now under
  // it, then the arrowed-to row must still be the only painted one.
  const underPointer = await handle.page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="menuitem"]')?.textContent,
    pointer,
  );
  expect(underPointer).toBeTruthy();
  expect(underPointer).not.toBe(await rows.nth(arrowedIndex).textContent());
  await expect
    .poll(() =>
      handle.page.evaluate(() => document.querySelector('[role="menuitem"]:hover')?.textContent),
    )
    .toBe(underPointer);
  expect(paintedIndexes(await rowBackgrounds())).toEqual([arrowedIndex]);
  await handle.shot('at-popup-hover-and-arrows');

  // A real mouse move onto another row takes the highlight back.
  await moveMouseOntoRow(arrowedIndex - 1);
  await expect.poll(async () => paintedIndexes(await rowBackgrounds())).toEqual([arrowedIndex - 1]);

  await handle.page.keyboard.press('Escape');
  await expect(menu()).toHaveCount(0);
  await clearFreshLine();
  expect(await editorVisibleText()).toBe(original);
});
