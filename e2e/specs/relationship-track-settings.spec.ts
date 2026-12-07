import { test, expect, type Locator, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launchApp, type AppHandle } from '../launch.js';
import { noteEditor, openNote } from '../notes.js';

// e2e/fixtures/track-library/alpha/timeline/4725-132-first-contract.md: the event whose directives the tests read.
const FIRST_CONTRACT = path.join('alpha', 'timeline', '4725-132-first-contract.md');
// e2e/fixtures/track-library/alpha/notes/factions/silver-guild.md
const SILVER_GUILD = path.join('alpha', 'notes', 'factions', 'silver-guild.md');
// e2e/fixtures/track-library/alpha/timeline/4725-132-first-contract.md: its Favour (cn01) directive.
const FAVOUR_DIRECTIVE =
  '{{cn01.change Favour change: {amount:+3} {observer:[[sg01]]} favour for {holder:[[pa01]]} — {reason:delivered the contract on time}}}';
// e2e/fixtures/track-library/beta/timeline/4725-163-the-quay-fire.md: its Favour (cn01) directive.
const QUAY_FIRE = path.join('beta', 'timeline', '4725-163-the-quay-fire.md');
const QUAY_FIRE_FAVOUR_DIRECTIVE =
  '{{cn01.change Favour change: {amount:+2} {observer:[[hl01]]} favour for {holder:[[pb01]]} — {reason:fought the quay fire}}}';
// e2e/fixtures/track-library/relationship-tracks.json: cn01 is used by alpha and beta.
const CAMPAIGNS_USING_FAVOUR = '2 campaigns';
// e2e/fixtures/track-library: Standing (or01) and Ties (ct01) are used by alpha only. Issue #263:
// saving a track in use warns with the count.
const USED_BY_ALPHA_ONLY = 'Used by 1 campaign';
// e2e/fixtures/track-library/relationship-tracks.json
const TRACK_LIBRARY = 'relationship-tracks.json';
// Issue #263: a clone is named after its original.
const PF2E_COPY = 'PF2E Reputation copy';
// The clone's Change template, reordered to ask for the holder first.
const HOLDER_FIRST_TEMPLATE =
  'Rep change: {holder} rep with {observer} changes by {amount:Reputation change} — {reason}';
// The reason the PF2E clone test writes into its directive.
const CLONE_REASON = 'brokered the grain deal';
// Issue #263: what a directive of a deleted track shows as its problem.
const DELETED_TRACK_TITLE = 'Relationship track Favour (cn01) was deleted';
// Issue #263: the settings group holding the defaults new directives start with.
const DEFAULTS_GROUP = 'Defaults for new directives';
// The reason the defaults test types after walking past the pre-filled blanks.
const DEFAULTS_REASON = 'settled the harbour dues';
// e2e/fixtures/track-library/alpha/notes: Mara Venn (mv01) as holder, Silver Guild (sg01) as
// observer. PF2E Reputation's Change asks for amount, holder, observer, then reason.
const DEFAULTS_DIRECTIVE = `{{rp01.change {amount:1} rep for {holder:[[mv01]]} with {observer:[[sg01]]} — {reason:${DEFAULTS_REASON}}}}`;
// e2e/fixtures/track-library/alpha/settings.json
const ALPHA_SETTINGS = path.join('alpha', 'settings.json');

let handle: AppHandle;

const modal = (): Locator => handle.page.getByTestId('campaign-settings-modal');
const confirmDialog = (): Locator => handle.page.getByRole('dialog');
const eventModal = (): Locator => handle.page.getByTestId('event-editor-modal');
const eventEditor = (): Locator => eventModal().getByTestId('markdown-editor').getByRole('textbox');
const fileText = (relative: string): string =>
  readFileSync(path.join(handle.workspaceDir, relative), 'utf8');
// Saving an event rewrites its frontmatter (key order, blank lines), so files a test saved through
// the app are compared by their lines.
const contentLines = (text: string): string[] =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .sort();
const savedTrack = (name: string): { id: string; actions: { template: string }[] } | undefined =>
  JSON.parse(fileText(TRACK_LIBRARY)).custom.find((t: { name: string }) => t.name === name);

test.beforeAll(async () => {
  handle = await launchApp({
    fixture: 'track-library',
    campaign: 'alpha',
    outputDir: 'e2e/output/relationship-track-settings',
  });
  await handle.openCampaign();
  // Jumping from a Relationships entry to its event leaves the timeline on that event, where the
  // tests open it by its card.
  await handle.goToView('relationships');
  await handle.page.getByRole('tab', { name: /^Ties/ }).click();
  const reason = handle.page.getByText('shared the profit');
  // Clicking the row opens its history below it; the history's reason, the last match, is the
  // link to its event.
  await reason.click();
  await reason.last().click();
  await expect(eventCard()).toBeVisible();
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

function eventCard(): Locator {
  return handle.page.getByTestId('event-card').filter({ hasText: 'First Contract' });
}

async function openSettings(): Promise<void> {
  await handle.page.getByRole('button', { name: /^Switch view/ }).click();
  await handle.page.getByRole('button', { name: /Settings/ }).click();
  await modal().getByRole('button', { name: 'Relationship tracks' }).click();
  // The sidebar scrolls to the section smoothly; wait for it to stop.
  const heading = modal().getByRole('heading', { name: 'Relationship tracks' });
  let lastTop = Number.NaN;
  await expect
    .poll(async () => {
      const top = (await handle.measure(heading))[0].box.y;
      const settled = top === lastTop;
      lastTop = top;
      return settled;
    })
    .toBe(true);
}

async function closeSettings(): Promise<void> {
  await modal().getByRole('button', { name: 'Close' }).first().click();
  await expect(modal()).toHaveCount(0);
}

async function openFirstContract(): Promise<void> {
  await handle.goToView('timeline');
  const edit = eventCard().getByRole('button', { name: 'Edit' });
  if (!(await edit.isVisible())) await eventCard().click();
  await edit.click();
  await expect(eventEditor()).toBeVisible();
}

async function closeFirstContract(): Promise<void> {
  // Close sits in the footer, outside the modal's own element.
  await handle.page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(eventModal()).toHaveCount(0);
}

/** Saves the open track editor for a track no campaign uses: no warning. */
async function saveUnusedTrack(): Promise<void> {
  await modal().getByRole('button', { name: 'Save', exact: true }).click();
  await expect(confirmDialog()).toHaveCount(0);
}

/** Saves the open track editor for a track in use, checking and accepting the warning. */
async function saveUsedTrack(usedBy: string): Promise<void> {
  await modal().getByRole('button', { name: 'Save', exact: true }).click();
  await expect(confirmDialog()).toContainText(usedBy);
  await confirmDialog().getByRole('button', { name: 'OK' }).click();
  await expect(confirmDialog()).toHaveCount(0);
}

/** The "Relationships" submenu of the editor menu opened by right-clicking `target`. */
async function relationshipsMenu(target: Locator): Promise<Locator> {
  await target.click({ button: 'right' });
  const menu = handle.page.getByRole('menu');
  await menu.getByText('Relationships').click();
  return handle.page.getByRole('menu').last();
}

test('disabled Attitude leaves the / menu; existing Attitude directives still show', async () => {
  const noteBefore = fileText(SILVER_GUILD);
  await openSettings();
  const toggle = modal().getByRole('switch', { name: 'Enabled in this campaign: Attitude' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await handle.shot('track-settings-list');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await closeSettings();

  await openNote(handle, 'factions', 'silver-guild');
  await expect(noteEditor(handle).getByText(/attitude · set/i)).toBeVisible();
  const menu = await relationshipsMenu(noteEditor(handle).getByText(/guild of moneylenders/));
  await expect(menu.getByText('Standing')).toBeVisible();
  await expect(menu.getByText('Attitude')).toHaveCount(0);
  await handle.page.keyboard.press('Escape');
  await handle.page.keyboard.press('Escape');

  await handle.goToView('relationships');
  await expect(handle.page.getByRole('tab', { name: /^Attitude/ })).toContainText('2');

  await openSettings();
  await modal().getByRole('switch', { name: 'Enabled in this campaign: Attitude' }).click();
  await closeSettings();
  await openNote(handle, 'factions', 'silver-guild');
  const enabledMenu = await relationshipsMenu(
    noteEditor(handle).getByText(/guild of moneylenders/),
  );
  await expect(enabledMenu.getByText('Attitude')).toBeVisible();
  await handle.page.keyboard.press('Escape');
  await handle.page.keyboard.press('Escape');
  // The menus were only looked at: nothing was inserted.
  expect(fileText(SILVER_GUILD)).toBe(noteBefore);
});

/** Inserts a Change of the PF2E clone at the end of the open First Contract, whose last line is empty. */
async function insertCloneChange(): Promise<void> {
  await eventEditor().click();
  await handle.page.keyboard.press('ControlOrMeta+End');
  await handle.page.keyboard.type('/');
  const menu = handle.page.getByRole('menu');
  await menu.getByText('Relationships').click();
  await handle.page.getByRole('menu').getByText(PF2E_COPY).last().click();
  await handle.page.getByRole('menu').getByText('Change').last().click();
}

test('PF2E Reputation has no Delete; its clone opens unsaved, and its reordered Change template asks in the new order while earlier directives keep their wording and still count', async () => {
  const before = fileText(FIRST_CONTRACT);
  await openSettings();
  await expect(modal().getByRole('button', { name: 'Clone PF2E Reputation' })).toBeVisible();
  await expect(modal().getByRole('button', { name: 'Delete PF2E Reputation' })).toHaveCount(0);

  await modal().getByRole('button', { name: 'Clone PF2E Reputation' }).click();
  await expect(modal().getByLabel('Name', { exact: true })).toHaveValue(PF2E_COPY);
  expect(savedTrack(PF2E_COPY)).toBeUndefined();
  const bands = modal().getByLabel('Band 1 label');
  await bands.scrollIntoViewIfNeeded();
  await expect(bands).toBeVisible();
  await handle.shot('track-editor-numeric-bands');
  await saveUnusedTrack();
  await expect.poll(() => savedTrack(PF2E_COPY)).toBeDefined();
  const copyId = savedTrack(PF2E_COPY)!.id;
  await closeSettings();
  expect(fileText(FIRST_CONTRACT)).toBe(before);

  // A Change with the original template: amount, holder, observer, reason.
  await openFirstContract();
  await insertCloneChange();
  for (const value of ['5', 'Party', 'Silver', CLONE_REASON]) {
    await handle.page.keyboard.type(value);
    await handle.page.keyboard.press('Tab');
  }
  await closeFirstContract();
  const cloneDirective = `{{${copyId}.change {amount:5} rep for {holder:[[pa01]]} with {observer:[[sg01]]} — {reason:${CLONE_REASON}}}}`;
  const withClone = contentLines(`${before}\n${cloneDirective}`);
  expect(contentLines(fileText(FIRST_CONTRACT))).toEqual(withClone);

  await openSettings();
  await modal()
    .getByRole('button', { name: `Edit ${PF2E_COPY}` })
    .click();
  await modal().getByLabel('Action 1 template').fill(HOLDER_FIRST_TEMPLATE);
  const preview = modal()
    .getByText(/Rep change: choose holder rep with choose observer/)
    .first();
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toBeVisible();
  await handle.shot('track-editor-template-preview');
  await saveUsedTrack(USED_BY_ALPHA_ONLY);
  await expect.poll(() => savedTrack(PF2E_COPY)?.actions[0].template).toBe(HOLDER_FIRST_TEMPLATE);
  await closeSettings();
  expect(contentLines(fileText(FIRST_CONTRACT))).toEqual(withClone);

  await openFirstContract();
  await insertCloneChange();
  // The holder blank starts with alpha's default holder, The Party (settings.json).
  await expect(
    eventEditor().getByText(/rep change: the party rep with choose observer/i),
  ).toBeVisible();
  // The first blank asked for is the holder: its list offers the campaign's notes.
  await expect(handle.page.getByRole('option', { name: /The Party/ })).toBeVisible();
  await handle.page.keyboard.press('Escape');
  // The directive written above shows the new wording; the Favour one keeps its own.
  await expect(eventEditor().getByText('5 rep for The Party with Silver Guild')).toBeVisible();
  await expect(
    eventEditor().getByText('Favour change: +3 Silver Guild favour for The Party'),
  ).toBeVisible();
  // Take back the directive inserted only to see the new order.
  await handle.page.keyboard.press('ControlOrMeta+z');
  await closeFirstContract();
  expect(contentLines(fileText(FIRST_CONTRACT))).toEqual(withClone);

  // The earlier directive still counts on the clone's track.
  await handle.goToView('relationships');
  await handle.page.getByRole('tab', { name: new RegExp(`^${PF2E_COPY}`) }).click();
  const view = handle.page.getByTestId('relationships-view');
  const row = view.getByTestId('numeric-row').filter({ hasText: 'Silver Guild' });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('numeric-row-cell-entries')).toContainText('1');
  // PF2E Reputation's bands: Liked starts at 5.
  await expect(row.getByTestId('numeric-row-cell-band')).toHaveText('Liked');
  await expect(row.getByTestId('numeric-row-cell-value')).toContainText('5');
});

test("renaming a rung keeps existing directives' meaning and shows the new label", async () => {
  const eventBefore = fileText(FIRST_CONTRACT);
  const noteBefore = fileText(SILVER_GUILD);
  await openSettings();
  await modal().getByRole('button', { name: 'Edit Standing' }).click();
  // Standing's third rung is "Ally".
  const rung = modal().getByLabel('Rung 3 name');
  await expect(rung).toHaveValue('Ally');
  await rung.fill('Friend');
  await saveUsedTrack(USED_BY_ALPHA_ONLY);
  await expect.poll(() => fileText(TRACK_LIBRARY)).toContain('"Friend"');
  await closeSettings();

  await handle.goToView('relationships');
  await handle.page.getByRole('tab', { name: /^Standing/ }).click();
  await expect(
    handle.page.getByTestId('relationships-view').getByText('Friend').first(),
  ).toBeVisible();
  await expect(handle.page.getByTestId('relationships-view').getByText('Ally')).toHaveCount(0);
  expect(fileText(FIRST_CONTRACT)).toBe(eventBefore);
  expect(fileText(SILVER_GUILD)).toBe(noteBefore);
});

test('making business partner mutual after one-way use shows it on both sides', async () => {
  await handle.goToView('relationships');
  await handle.page.getByRole('tab', { name: /^Ties/ }).click();
  const view = handle.page.getByTestId('relationships-view');
  await expect(view.getByText('business partner')).toHaveCount(1);

  // Settings opens over the Relationships view, which stays open throughout.
  await openSettings();
  await modal().getByRole('button', { name: 'Edit Ties' }).click();
  await expect(modal().getByLabel('Option 1 label')).toHaveValue('business partner');
  await modal().getByLabel('Option 1 mutual').click();
  await saveUsedTrack(USED_BY_ALPHA_ONLY);
  await expect.poll(() => fileText(TRACK_LIBRARY)).toContain('"mutual": true');
  await closeSettings();

  await expect(view.getByText('business partner')).toHaveCount(2);
  await expect(view.getByText('Mara Venn').first()).toBeVisible();
  await expect(view.getByText('The Party').first()).toBeVisible();
});

test('deleting a track used in alpha and beta warns 2; its directives show as deleted-track errors', async () => {
  const before = fileText(FIRST_CONTRACT);
  await openSettings();
  await modal().getByRole('button', { name: 'Delete Favour' }).click();
  await expect(confirmDialog()).toContainText(CAMPAIGNS_USING_FAVOUR);
  await handle.shot('track-delete-warning');
  await confirmDialog().getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(modal().getByRole('button', { name: 'Delete Favour' })).toHaveCount(0);
  await closeSettings();

  await openFirstContract();
  await expect(eventEditor().getByText('{{cn01.change', { exact: false })).toBeVisible();
  await expect(eventEditor().getByTitle(DELETED_TRACK_TITLE)).toBeVisible();
  await closeFirstContract();
  expect(fileText(FIRST_CONTRACT)).toContain(FAVOUR_DIRECTIVE);
  expect(fileText(QUAY_FIRE)).toContain(QUAY_FIRE_FAVOUR_DIRECTIVE);
  expect(
    fileText(FIRST_CONTRACT)
      .split('\n')
      .filter((l) => l.includes('cn01.change')),
  ).toEqual(before.split('\n').filter((l) => l.includes('cn01.change')));
});

test('the ? beside Relationship tracks explains each track kind; Escape closes only the help', async () => {
  await openSettings();
  await modal().getByRole('button', { name: 'About track kinds' }).click();
  const help = handle.page.getByRole('dialog', { name: 'Track kinds' });
  await expect(help.getByRole('tab', { name: 'Numeric' })).toHaveAttribute('aria-selected', 'true');
  await help.getByRole('tab', { name: 'Ordinal' }).click();
  // Issue #263: the Ordinal tab names its action kinds, Adjust and Set, and the note rule.
  await expect(help.getByRole('tabpanel')).toContainText('Adjust moves up or down');
  await expect(help.getByRole('tabpanel')).toContainText('Notes can only Set');
  await handle.shot('track-kind-help');
  await handle.page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(modal()).toBeVisible();
  await closeSettings();
});

/** Picks a note for one of the defaults' note rows. */
async function chooseDefaultNote(
  role: 'holder' | 'observer',
  query: string,
  name: string,
): Promise<void> {
  const group = modal().getByRole('region', { name: DEFAULTS_GROUP });
  await group.getByRole('button', { name: `Choose default ${role}` }).click();
  await group.getByLabel(`Default ${role}`).fill(query);
  await group.getByRole('option', { name: new RegExp(name) }).click();
  await expect(group.getByText(name, { exact: true })).toBeVisible();
}

test('defaults for holder, observer and value pre-fill a directive inserted from the / menu, and the walk still stops on each', async () => {
  await openSettings();
  const group = modal().getByRole('region', { name: DEFAULTS_GROUP });
  await group.scrollIntoViewIfNeeded();
  await chooseDefaultNote('holder', 'mara', 'Mara Venn');
  await chooseDefaultNote('observer', 'silver', 'Silver Guild');
  // The value saves on Enter (or when the field loses focus).
  await group.getByLabel('Value').fill('1');
  await group.getByLabel('Value').press('Enter');
  await expect
    .poll(() => JSON.parse(fileText(ALPHA_SETTINGS)))
    .toMatchObject({
      defaultReputationHolder: 'mv01',
      defaultReputationObserver: 'sg01',
      defaultReputationValue: '1',
    });
  await handle.shot('relationship-defaults');
  await closeSettings();

  await openFirstContract();
  await eventEditor().click();
  await handle.page.keyboard.press('ControlOrMeta+End');
  await handle.page.keyboard.type('/');
  await handle.page.getByRole('menu').getByText('Relationships').click();
  await handle.page.getByRole('menu').getByText('PF2E Reputation', { exact: true }).last().click();
  await handle.page.getByRole('menu').getByText('Change', { exact: true }).last().click();
  await expect(eventEditor().getByText('1 rep for Mara Venn with Silver Guild')).toBeVisible();
  // The walk stops on amount, holder and observer before the reason. Tab keeps the amount;
  // Enter, with each note blank's list open, keeps its default rather than the list's top row.
  await handle.page.keyboard.press('Tab');
  for (const name of ['Mara Venn', 'Silver Guild']) {
    await expect(handle.page.getByRole('option', { name: new RegExp(name) })).toBeVisible();
    await handle.page.keyboard.press('Enter');
  }
  await handle.page.keyboard.type(DEFAULTS_REASON);
  await expect(eventEditor().getByText('1 rep for Mara Venn with Silver Guild')).toBeVisible();
  await closeFirstContract();
  expect(fileText(FIRST_CONTRACT)).toContain(DEFAULTS_DIRECTIVE);
});
