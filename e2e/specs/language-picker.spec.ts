import { test, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launchApp, type AppHandle, type Measurement } from '../launch.js';

const TOLERANCE = 1;
// From #315: the picker is named "Language" and lists each locale by its own name; only English ships.
const PICKER_NAME = 'Language';
const ENGLISH = 'English';
const ENGLISH_CODE = 'en';
// From #315: the choice is saved app-wide in userData/config.json under "language".
const CONFIG_KEY = 'language';

let handle: AppHandle;

const picker = (page: Page): Locator => page.getByRole('combobox', { name: PICKER_NAME });
const topBar = (page: Page): Locator => page.getByRole('banner');
const changeDirectory = (page: Page): Locator =>
  page.getByRole('button', { name: 'Change Directory' });
const logo = (page: Page): Locator => page.getByRole('img', { name: 'TableTop Timeline' });

const savedConfig = (): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(handle.userDataDir, 'config.json'), 'utf-8'));

type Box = Measurement['box'];

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - TOLERANCE &&
    inner.y >= outer.y - TOLERANCE &&
    inner.x + inner.width <= outer.x + outer.width + TOLERANCE &&
    inner.y + inner.height <= outer.y + outer.height + TOLERANCE
  );
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width - TOLERANCE &&
    b.x < a.x + a.width - TOLERANCE &&
    a.y < b.y + b.height - TOLERANCE &&
    b.y < a.y + a.height - TOLERANCE
  );
}

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: 'reputation',
    outputDir: 'e2e/output/language-picker',
  });
  await picker(handle.page).waitFor();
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

test('The Language picker sits in the campaign manager top bar, lists English, saves to config.json, survives a relaunch, and the page lang is en', async () => {
  const { page } = handle;

  await expect(picker(page).getByRole('option')).toHaveText([ENGLISH]);
  await expect(picker(page)).toHaveValue(ENGLISH_CODE);

  const [bar] = await handle.measure(topBar(page));
  const [select] = await handle.measure(picker(page));
  expect(inside(select.box, bar.box)).toBe(true);
  for (const other of [changeDirectory(page), logo(page)]) {
    const [otherBox] = await handle.measure(other);
    expect(overlaps(select.box, otherBox.box)).toBe(false);
  }
  await handle.shot('language-picker');

  await picker(page).selectOption(ENGLISH_CODE);
  await expect.poll(() => savedConfig()[CONFIG_KEY]).toBe(ENGLISH_CODE);
  await expect(page.locator('html')).toHaveAttribute('lang', ENGLISH_CODE);

  // Relaunch on the same user-data folder: the app-wide choice is still there.
  await handle.relaunch();
  await picker(handle.page).waitFor();
  await expect(picker(handle.page)).toHaveValue(ENGLISH_CODE);
  await expect(handle.page.locator('html')).toHaveAttribute('lang', ENGLISH_CODE);
  expect(savedConfig()[CONFIG_KEY]).toBe(ENGLISH_CODE);
});
