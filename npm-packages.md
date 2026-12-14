# npm packages

How to add or update npm packages in TableTop Timeline. npm's safeguards (pins, release age, install-script review) exist on purpose. Keep them working.

## When you add or update a package

- [ ] Pins: every version is pinned exactly. `.npmrc` `save-exact=true` does this. Don't hand-write `^` or `~`.
- [ ] Release age: npm refuses versions published less than 7 days ago (`.npmrc` `min-release-age=7`). If you need a newer fix, wait. Don't bypass it.
- [ ] npm version: use Node 24 (`.nvmrc`) and npm 12.2.3 or newer (`devEngines` in `package.json`, `onFail: error`). Older npm silently ignores `min-release-age`, which is why it is enforced. An older npm refuses every command in the repo, so upgrade from outside it: `npm install -g npm@12.2.3`.
- [ ] Updating npm itself: change `packageManager` in `package.json`. CI (`.github/actions/setup-node-npm`) and cloud sessions (`.claude/hooks/session-start.sh`) install exactly that version. The 7-day rule applies to npm too. Raise the `devEngines` minimum only when the repo needs something the newer npm adds.
- [ ] Install scripts: `.npmrc` `strict-allow-scripts=true` makes npm refuse to install any dependency whose install script isn't covered by `allowScripts` in package.json (`ESTRICTALLOWSCRIPTS`). Entries are pinned to the reviewed version, so adding or updating such a package fails until it's re-reviewed:
  1. `npm install --ignore-scripts`, then `npm install-scripts ls`, and read the script in `node_modules/<pkg>/`. Use `--ignore-scripts` only for this review.
  2. To allow it, `npm install-scripts approve <pkg>`, which writes a pinned entry. To deny it, add `"<pkg>@<version>": false` to `allowScripts` by hand. `npm install-scripts deny` writes an unpinned entry that is never re-reviewed.
  3. Give the reason in the commit message, then run `npm ci`.

  Don't commit the result of `npm install-scripts prune` run on Linux: it drops entries for macOS-only packages such as `fsevents`, which breaks macOS CI.
- [ ] Audit: after any change, `npm audit` must not report anything new; the goal is 0. CI's non-blocking `npm audit (advisory)` job shows the current state on PRs.
- [ ] Overrides: scope each `overrides` entry under the package that needs it, as `app-builder-lib` does. Put its reason and removal condition in the commit message that adds it. Don't add global overrides.

## Never (for people and AI agents)

Unless the user has explicitly agreed to it for that change:

- Pass `--dangerously-allow-all-scripts`, `--allow-scripts=…`, `--no-strict-allow-scripts`, `--min-release-age=0`, `--before=…`, `--force`, `--legacy-peer-deps` or `--no-verify`.
- Run `npm install-scripts approve --all`, or approve a script you haven't read.
- Weaken a safeguard by any route: CLI flags, `npm_config_*` environment variables, `npm config set` (user or global), `~/.npmrc`, editing `.npmrc` / `devEngines` / `allowScripts` / `overrides`, or hand-editing `package-lock.json`.
- Run `npx -y npm@<other version>` to get around the `devEngines` check.

If a safeguard blocks you, stop and tell the user what is blocked and why.
