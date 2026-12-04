# npm packages

How to add or update npm packages in TableTop Timeline. npm's safeguards (pins, release age, install-script review) exist on purpose. Keep them working.

## When you add or update a package

- [ ] Pins: every version is pinned exactly. `.npmrc` `save-exact=true` does this. Don't hand-write `^` or `~`.
- [ ] Release age: npm refuses versions published less than 7 days ago (`.npmrc` `min-release-age=7`). If you need a newer fix, wait. Don't bypass it.
- [ ] npm version: use Node 24 (`.nvmrc`) and npm 11.10 or newer (`devEngines` in `package.json`, `onFail: error`). Older npm silently ignores `min-release-age`, which is why it is enforced.
- [ ] Install scripts: `.npmrc` `strict-allow-scripts=true` makes npm refuse any install where a dependency has an install script not covered by `allowScripts` (error `ESTRICTALLOWSCRIPTS`). Nothing is installed. Entries are pinned to the reviewed version, both approvals and denials (e.g. `"esbuild@0.28.2": false`), so adding or updating a package with an install script fails until it is re-reviewed:
  - run `npm install --ignore-scripts` so the package lands without running anything;
  - run `npm install-scripts ls` and read the script source in `node_modules/<pkg>/`;
  - to allow it, run `npm install-scripts approve <pkg>`, which writes a pinned `pkg@x.y.z: true` entry;
  - to deny it, write a pinned `false` entry by hand or with `npm pkg set 'allowScripts.<pkg>@<version>'=false --json`. Don't use `npm install-scripts deny`: it writes a name-only entry that is never re-reviewed;
  - give the reason in the commit message, then run a normal `npm install` or `npm ci`;
  - don't run `npm install-scripts prune` and commit the result on Linux. It deletes entries for packages not installed on that platform (e.g. the macOS-only `fsevents@2.3.3`), and the macOS CI runner then fails. Use `prune --dry-run` and remove only entries for packages gone from `package-lock.json`.
- [ ] Audit: after any change, `npm audit` should report 0 vulnerabilities. CI runs a non-blocking `npm audit (advisory)` job on PRs.
- [ ] Overrides: scope each `overrides` entry under the package that needs it, as `app-builder-lib` does. Put its reason and removal condition in the commit message that adds it. Don't add global overrides.

## Never (for people and AI agents)

Unless the user has explicitly agreed to it for that change:

- Pass `--dangerously-allow-all-scripts`, `--allow-scripts=…`, `--min-release-age=0`, `--before=…`, `--force`, `--legacy-peer-deps` or `--no-verify`.
- Run `npm install-scripts approve --all`, or approve a script you haven't read.
- Edit `.npmrc`, `devEngines`, `allowScripts` or `overrides` to weaken a safeguard.
- Run `npx -y npm@<other version>` to get around the `devEngines` check.

If a safeguard blocks you, stop and tell the user what is blocked and why.
