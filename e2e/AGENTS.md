# `e2e/` — Real-App Specs and Visual-Change Detection

Playwright specs that drive the real Electron app (`e2e/specs/`), plus the harness they share
(`launch.ts`, `doctor.ts`). Commands and fixtures are in the `run-app` skill.

## Principles

- Specs assert **measurements and behaviour**. Screenshots are evidence and visual
  checkpoints; they are never committed. Baselines and results live in the gitignored
  `e2e/output/`.
- `handle.shot(name)` always writes `<outputDir>/<name>.png`. Inside a test it also attaches
  the image to the test report and compares it with its baseline
  (`expect.soft(page).toHaveScreenshot`) when one exists or the run is recording baselines.
  With no baselines recorded nothing is compared and nothing is printed, so a plain
  `npm run e2e` is unaffected.
- The comparison is soft: one changed screenshot does not stop the test's other assertions,
  and every changed screenshot is reported in one run.
- A shot with no baseline, in a run that has baselines, is new: it is not compared, and the
  run prints `e2e: new screenshot <spec file>/<name> has no baseline — not compared` and
  annotates the test `new-screenshot`.
- `handle.userDataDir` is the Electron user-data folder (holding `config.json`). `await handle.relaunch()` closes the app and starts it again on the same user-data and workspace folders; `handle.app` and `handle.page` then refer to the new app.
- `handle.failureShot(testInfo)` writes and attaches `failed-<test title>.png`. It is never
  compared or recorded.

## Writing a spec

Copy `e2e/specs/reputation-numeric.spec.ts`:

- One `launchApp` per file, in `beforeAll`.
- Take the window size from `handle.size`; compare with ±1 px tolerance.
- Assert absence with `expect(locator).toHaveCount(0)`.
- Call `handle.shot()` at the states that matter (hover, open popups, scrolled, edges).
- Call `handle.failureShot(testInfo)` in `afterEach`.
- Find elements the way a user would: `getByRole`, `getByLabel`, `getByText` first. Where an
  element has no user-facing handle, add a kebab-case `data-testid` to the product component
  (inert; only the ids the specs use) and use `getByTestId`. Never CSS classes. A
  DOM-side `elementFromPoint` check uses `closest('[data-testid="…"]')`.
  Exception: the drawn CodeMirror caret (`.cm-cursor`, scoped to the editor) may be read to
  measure the caret line, because a selection rect on an empty line is zero-size.
- `handle.measure(locator)` takes a Playwright `Locator`.
- Never import from `src/` in specs or the harness. State expected values from the
  requirement in the test (a named constant with a one-line comment saying where it comes
  from). Exception: `e2e/fixtures/__tests__/reputation-fixture.test.ts` validates the
  fixture with the app's real parsers and `LATEST_VERSION`, so it fails when a new migration
  lands until the fixture is updated.

## Fixtures with several campaigns

A fixture folder containing `workspace.json` is a *workspace fixture*: its contents are copied
as the workspace root (campaign folders, plus workspace files such as
`relationship-tracks.json`) instead of into a subfolder. Pass `campaign: '<folder>'` to
`launchApp`; it is required for a workspace fixture, and `handle.openCampaign()` with no
argument opens that campaign. `track-library/` is one: campaigns `alpha` and `beta` sharing
three custom tracks. `e2e/fixtures/__tests__/workspace-fixtures.test.ts` guards every campaign
in every workspace fixture.

## Looking around

To see or measure the real app, write a throwaway spec in `e2e/scratch/` (gitignored; never
commit it), using the same helpers: `handle.shot(name)` attaches screenshots to the report and
`console.log(await handle.measure(locator))` prints numbers. Run it with `npm run e2e:scratch`
and view the report with `npm run e2e:report`. Scratch specs never run in `npm run e2e` or
`npm run e2e:baseline`, and their shots are never compared with or recorded as baselines.

## Visual-change workflow

1. Before changing anything, run `npm run e2e:baseline`, unfiltered: it deletes
   `e2e/output/baseline/` and records every `shot()` call against the current UI, so a
   filtered run would leave only a subset recorded.
2. Make the change.
3. Run `npm run e2e`. A failed `toHaveScreenshot(<name>.png)` check is exactly a screenshot
   that changed; measurement assertions still run.
4. Account for every changed screenshot. Expected: open
   `e2e/output/test-results/**/<name>-actual.png` and confirm it shows the intended change.
   Unexpected: open the `-expected`, `-actual` and `-diff` images beside it to see what moved,
   then fix it or explain it in the PR.
5. Open every new screenshot (`e2e/output/<spec>/<name>.png`) to check it, and say in the PR
   that it was new. It becomes a checkpoint at the next task's baseline.
6. Add a "Visual changes" section to the PR: each changed screenshot (name, expected or not,
   one line why) or "none", plus any new screenshots, with the command that reproduces the
   report: `npm run e2e -- -g "<titles>"` then `npm run e2e:report`. Every run writes the report to
   `playwright-report/` (gitignored) and never opens it.
7. When the task is done, delete `e2e/output/baseline/`, so a later plain `npm run e2e`
   doesn't compare against stale baselines.

## Rules

- Never re-record baselines mid-task, to make a difference go away or to include a new shot.
  Re-record only at the start of a new task.
- Baselines are only valid on the machine that recorded them: fonts and rendering differ
  between Linux and Windows.
- Coverage is the screenshots the specs take. New UI work adds or extends a spec that calls
  `handle.shot()`; a scratch spec gives no committed comparison.
- Baselines are stored per spec file (`e2e/output/baseline/<spec file>/<name>.png`), so a
  shot name only has to be unique within its spec.

## Pointers

- `run-app` skill: commands, fixtures, gotchas.
- `e2e/specs/reputation-numeric.spec.ts`: the spec template.
