---
name: run-app
description: Use this repo skill (instead of the generic built-in run skill) whenever you need to launch, run, drive, screenshot or measure the real TableTop Timeline Electron app, or verify a UI, CSS, layout, positioning, font, portal or z-order change in the real app. Covers e2e:doctor, e2e specs and fixtures.
---

# Run the Real App

Unit tests (vitest + happy-dom) cannot see CSS or layout; use the real app for UI, CSS,
layout, positioning, font, portal and z-order changes.

## Commands

- `npm run e2e:doctor` — run first. Ready = no check failed (Linux-only checks are skipped
  on Windows/macOS), including a trial launch that runs the launcher smoke spec. A failing
  check prints the exact fix.
- `npm run e2e` — all specs in `e2e/specs/`. One spec: `npm run e2e -- -g "<title>"`.
- `npm run e2e:baseline` — record screenshots of the current UI before a change. Visual-change
  workflow and rules: `e2e/AGENTS.md`.
- `npm run e2e:scratch` — run throwaway specs from the gitignored `e2e/scratch/` to look
  around; never part of `e2e`/`e2e:baseline`. See `e2e/AGENTS.md`.
- `npm run e2e:report` — view the last HTML report (`playwright-report/`; runs never open it).

## Writing a spec

Spec conventions, looking around with a scratch spec, and the visual-change workflow:
`e2e/AGENTS.md`.

## Adding a fixture

Any folder under `e2e/fixtures/` other than `__tests__` is a fixture: a plain campaign,
readable without the app (format in root `AGENTS.md`).

- `campaign.md` with `id` and `name`; ids are 4 chars `[a-z0-9]`.
- `settings.json` `version` = `LATEST_VERSION` in `src/main/migration/registry.ts`.
- Every note and event has `id`, `title` and a matching H1, so opening rewrites nothing.
  Event files are `<year>-<day-of-year>-<slug>.md` matching `epochSeconds` (see
  `buildNewFilename` in `src/main/migration/migrations/0003-rename-event-files.ts`).
- `timeline/state.json` with `in_game_now_seconds`; a vitest guard like
  `e2e/fixtures/__tests__/reputation-fixture.test.ts`.

A fixture with a `workspace.json` marker is a whole workspace of several campaign folders
(each following the rules above) plus workspace files; see `e2e/AGENTS.md`. Fixtures:
`reputation` (one campaign), `track-library` (workspace: `alpha`, `beta`, custom tracks).

## Gotchas

- Under xvfb the window opens at 800×600; the harness sets the content size (default
  1000×600; `size` in `launchApp` to change). `openCampaign` dismisses the "Campaign loaded" notice.
- F1/F2/F3 switch to Timeline/Notes/Relationships (`goToView` presses them).
- Text widths differ between Linux and Windows fonts; compare elements to each other, never
  absolute text widths.
- Never run `playwright install`; Electron needs no browsers. Electron downloads its binary
  lazily on first run: `node node_modules/electron/install.js` (doctor prints this).
- `TT_RENDERER=dist` makes the unpackaged app load `dist/` (harness sets it). CI's `e2e`
  job uploads `e2e/output/` as the `e2e-screenshots-Windows` / `e2e-screenshots-macOS` artifacts.
- Linux prerequisites: `scripts/setup-linux-e2e.sh` (run by the SessionStart hook in cloud sessions).
