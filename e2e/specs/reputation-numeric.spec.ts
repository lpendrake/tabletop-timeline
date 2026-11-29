import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { launchApp, type AppHandle, type Measurement } from '../launch.js';

const TOLERANCE = 1;
// From #275: a pointer within this many px of the right edge gets a right-anchored tooltip.
const RIGHT_EDGE_ZONE = 248;
const TRACK_TAB = 'PF2E Reputation';
const COLUMNS = ['entries', 'last', 'name', 'band', 'value'] as const;

let handle: AppHandle;

const view = (): Locator => handle.page.getByTestId('relationships-view');
const tooltip = (): Locator => handle.page.getByRole('tooltip');
const rows = (): Locator => handle.page.getByTestId('numeric-row');
const pickerButton = (): Locator => handle.page.getByTestId('holder-picker-button');
const dropdown = (): Locator => handle.page.getByTestId('holder-dropdown');

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: 'reputation',
    outputDir: 'e2e/output/reputation-numeric',
  });
  await handle.openCampaign('Reputation Fixture');
  await handle.goToView('relationships');
  const { page } = handle;
  const tab = page.getByRole('tab', { name: new RegExp(`^${TRACK_TAB}`) });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await pickerButton().click();
  await dropdown().getByRole('option').filter({ hasText: 'All holders' }).click();
  await expect(dropdown()).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /standing with \d+/, expanded: true }).first(),
  ).toBeVisible();
});

test.afterAll(async () => {
  await handle?.close();
});

test.beforeEach(async () => {
  await view().evaluate((el) => {
    el.scrollTop = 0;
  });
  await handle.page.mouse.move(1, 1);
  await expect(tooltip()).toHaveCount(0);
});

test.afterEach(async ({}, testInfo: TestInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  try {
    await handle.failureShot(testInfo);
  } catch (error) {
    console.warn(`Could not take the failure screenshot for "${testInfo.title}":`, error);
  }
});

async function scrollViewTo(top: number): Promise<number> {
  await view().evaluate((el, y) => {
    el.scrollTop = y;
  }, top);
  const [measured] = await handle.measure(view());
  return measured.scroll.scrollTop;
}

function expectClose(actual: number, expected: number, what: string): void {
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(
    TOLERANCE,
  );
}

/** One measurement per row for a column's cell, in row order. */
async function rowCells(column: string): Promise<Measurement[]> {
  const measuredRows = await handle.measure(rows());
  const cells = await handle.measure(rows().getByTestId(`numeric-row-cell-${column}`));
  expect(cells).toHaveLength(measuredRows.length);
  return cells;
}

/**
 * Scrolls a plot dot to the middle of the view, clear of the sticky header, and moves the
 * pointer onto its centre: the first dot, or the one furthest right.
 */
async function hoverDot(pick: 'first' | 'rightmost'): Promise<{ x: number; y: number }> {
  const dots = rows().getByTestId('numeric-plot-dot');
  const boxes = (await handle.measure(dots)).map((m) => m.box);
  const index =
    pick === 'rightmost' ? boxes.reduce((best, b, i) => (b.x > boxes[best].x ? i : best), 0) : 0;
  const dot = dots.nth(index);
  await dot.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const [header] = await handle.measure(handle.page.getByTestId('numeric-header'));
  await view().evaluate((el, headerHeight) => {
    el.scrollTop -= headerHeight;
  }, header.box.height);
  const [{ box }] = await handle.measure(dot);
  const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  await handle.page.mouse.move(point.x, point.y);
  return point;
}

async function leavePlot(): Promise<void> {
  await handle.page.mouse.move(1, 1);
  await expect(tooltip()).toHaveCount(0);
}

test('sticky header stays pinned to the top of the view with no rows above it after scrolling', async () => {
  const scrollTop = await scrollViewTo(300);
  expect(scrollTop).toBeGreaterThan(0);
  const [measuredView] = await handle.measure(view());
  const [header] = await handle.measure(handle.page.getByTestId('numeric-header'));
  expectClose(header.box.y, measuredView.box.y, 'header top vs view top');
  const hit = await handle.page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return {
        inHeader: !!el?.closest('[data-testid="numeric-header"]'),
        inRow: !!el?.closest('[data-testid="numeric-row"]'),
      };
    },
    { x: header.box.x + header.box.width / 2, y: header.box.y + 1 },
  );
  expect(hit).toEqual({ inHeader: true, inRow: false });
  // The hit test only means something if a scrolled row really sits under the header.
  const measuredRows = await handle.measure(rows());
  const underHeader = measuredRows.some(
    (r) => r.box.y < header.box.y + header.box.height && r.box.y + r.box.height > header.box.y,
  );
  expect(underHeader, 'a row overlaps the header band').toBe(true);
  await handle.shot('header-scrolled');
});

test('header column titles line up with the row cells under them', async () => {
  for (const column of COLUMNS) {
    const [th] = await handle.measure(handle.page.getByTestId(`numeric-header-cell-${column}`));
    for (const [i, c] of (await rowCells(column)).entries()) {
      expectClose(c.box.x, th.box.x, `${column} cell of row ${i} vs its header`);
    }
  }
  const [axis] = await handle.measure(handle.page.getByTestId('numeric-axis'));
  const plots = await handle.measure(rows().getByTestId('numeric-plot'));
  expect(plots.length).toBeGreaterThan(0);
  for (const [i, plot] of plots.entries()) {
    expectClose(plot.box.x, axis.box.x, `plot ${i} left vs axis`);
    expectClose(plot.box.width, axis.box.width, `plot ${i} width vs axis`);
  }
});

test('band labels sit over their band spans', async () => {
  const labels = await handle.measure(handle.page.getByTestId('numeric-axis-band-label'));
  const plots = rows().getByTestId('numeric-plot');
  const plotCount = await plots.count();
  expect(plotCount).toBeGreaterThan(0);
  for (let r = 0; r < plotCount; r++) {
    const bands = await handle.measure(plots.nth(r).getByTestId('numeric-row-band'));
    expect(bands).toHaveLength(labels.length);
    for (const [i, label] of labels.entries()) {
      expectClose(bands[i].box.x, label.box.x, `row ${r} band ${i} left`);
      expectClose(bands[i].box.width, label.box.width, `row ${r} band ${i} width`);
    }
  }
});

test('plot tooltip opens above the pointer', async () => {
  try {
    const pointer = await hoverDot('first');
    const [tip] = await handle.measure(tooltip());
    expect(tip.box.y + tip.box.height).toBeLessThanOrEqual(pointer.y + TOLERANCE);
    // Portalled to <body> so a faded row or transformed ancestor cannot dim or displace it.
    const parentIsBody = await tooltip().evaluate((el) => el.parentElement === document.body);
    expect(parentIsBody, 'tooltip is a direct child of <body>').toBe(true);
    await handle.shot('tooltip-above-pointer');
  } finally {
    await leavePlot();
  }
});

test("plot tooltip uses the app font, not the browser's default serif", async () => {
  try {
    await hoverDot('first');
    const [tip] = await handle.measure(tooltip());
    const appFont = await handle.page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.fontFamily = 'var(--app-font)';
      document.body.append(probe);
      const resolved = getComputedStyle(probe).fontFamily;
      probe.remove();
      return resolved;
    });
    expect(appFont).toMatch(/\S/);
    expect(tip.style.fontFamily).toBe(appFont);
    expect(tip.style.fontFamily).not.toMatch(/^"?(serif|times)/i);
  } finally {
    await leavePlot();
  }
});

test('plot tooltip stays inside the window and beside the pointer at the right edge', async () => {
  try {
    const pointer = await hoverDot('rightmost');
    const { width } = handle.size;
    expect(pointer.x).toBeGreaterThan(width - RIGHT_EDGE_ZONE);
    const [tip] = await handle.measure(tooltip());
    expect(tip.box.x).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(tip.box.x + tip.box.width).toBeLessThanOrEqual(width + TOLERANCE);
    expect(Math.abs(tip.box.x + tip.box.width - pointer.x)).toBeLessThanOrEqual(2);
    await handle.shot('tooltip-right-edge');
  } finally {
    await leavePlot();
  }
});

test('holder picker list draws above the rows', async () => {
  await scrollViewTo(0);
  const { page } = handle;
  await pickerButton().click();
  try {
    const options = await handle.measure(dropdown().getByRole('option'));
    const [list] = await handle.measure(dropdown().getByRole('listbox'));
    const shown = options.filter(
      (o) => o.box.y >= list.box.y && o.box.y + o.box.height <= list.box.y + list.box.height,
    );
    expect(shown.length).toBeGreaterThan(1);
    // The search field and the dropdown's top edge reach up beside the sticky header.
    const [dropdownBox] = await handle.measure(dropdown());
    const [search] = await handle.measure(page.getByLabel('Search holders'));
    const probes = [
      ...shown.map((o) => ({ what: `option ${o.text}`, box: o.box })),
      { what: 'search field', box: search.box },
      { what: 'dropdown top edge', box: { ...dropdownBox.box, height: 4 } },
    ];
    for (const { what, box } of probes) {
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const inDropdown = await page.evaluate(
        ([px, py]) =>
          !!document.elementFromPoint(px, py)?.closest('[data-testid="holder-dropdown"]'),
        [x, y],
      );
      expect(inDropdown, `${what} is covered`).toBe(true);
    }
    await handle.shot('holder-picker-open');
  } finally {
    await page.keyboard.press('Escape');
    await expect(dropdown()).toHaveCount(0);
  }
});

test('last change dates are not cut off at the default column width', async () => {
  const fits = await rows()
    .getByTestId('numeric-row-cell-last')
    .evaluateAll((els) =>
      els.map((el) => ({
        text: el.textContent ?? '',
        content: el.scrollWidth,
        shown: el.clientWidth,
      })),
    );
  expect(fits.length).toBeGreaterThan(0);
  // The fixture's widest Golarion case: a set to the track's lowest value (the widest amount) and a two-digit day in the widest month.
  expect(fits.map((f) => f.text)).toContain('= −50 31 Lamashan 4725');
  for (const f of fits) {
    expect(f.content, `"${f.text}" needs ${f.content}px of ${f.shown}px`).toBeLessThanOrEqual(
      f.shown,
    );
  }
});
