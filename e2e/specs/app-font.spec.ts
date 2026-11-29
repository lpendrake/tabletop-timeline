import { test, expect, type TestInfo } from '@playwright/test';
import { launchApp, type AppHandle } from '../launch.js';

// The bundled font named by #287; the app's font stack must start with it.
const APP_FONT_FAMILY = 'Inter Variable';
// A Times New Roman computed value is what unstyled body-mounted UI falls back to.
const BROWSER_SERIF_DEFAULT = /times/i;

let handle: AppHandle;

test.beforeAll(async () => {
  handle = await launchApp({ fixture: 'reputation', outputDir: 'e2e/output/app-font' });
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

async function resolvedAppFont(): Promise<string> {
  return handle.page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--app-font').trim(),
  );
}

test('the app renders text in the bundled Inter font', async () => {
  const appFont = await resolvedAppFont();
  expect(
    appFont.startsWith(`'${APP_FONT_FAMILY}'`) || appFont.startsWith(`"${APP_FONT_FAMILY}"`),
  ).toBe(true);

  const { checked, loadedFaces } = await handle.page.evaluate(async (family) => {
    await document.fonts.load(`16px "${family}"`);
    return {
      checked: document.fonts.check(`16px "${family}"`),
      loadedFaces: [...document.fonts].filter(
        (f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded',
      ).length,
    };
  }, APP_FONT_FAMILY);
  expect(checked).toBe(true);
  expect(loadedFaces).toBeGreaterThan(0);
});

test("UI mounted on the page body uses the app font, not the browser's serif default", async () => {
  // Right-clicking the now marker opens the advance-time popover, a portal into document.body.
  await handle.page.getByTitle('Right-click to advance time').click({ button: 'right' });
  const popoverTitle = handle.page.getByText('Advance Time', { exact: true });
  await expect(popoverTitle).toBeVisible();
  await handle.shot('advance-time-popover');

  const [measured] = await handle.measure(popoverTitle);
  expect(measured.style.fontFamily).toBe(await resolvedAppFont());
  expect(measured.style.fontFamily).not.toMatch(BROWSER_SERIF_DEFAULT);
});
