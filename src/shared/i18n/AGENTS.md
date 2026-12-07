# `src/shared/i18n/` — Translations

All user-facing text lives in message files here. No React, no IO. The lint guard (`eslint/i18n-guard.js`) fails the lint on hard-coded text; read this file before adding or changing any text.

## Where messages live

`locales/<locale>/<namespace>.json`. English (`en`) is the source locale and the fallback for any message another locale lacks. `resources.ts` imports every file and also declares the typed message keys, so `t('common:nope')` fails `npm run typecheck`. `index.ts` holds the single i18next instance (initialised synchronously at import), `t`, `LOCALES`, `isLocale` and `localeName`.

Never use an empty string as a message value: i18next treats `""` as missing.

## Namespaces

One namespace per feature area.

| Namespace       | Covers                                                                         |
| --------------- | ------------------------------------------------------------------------------ |
| `campaigns`     | Campaign manager and the setup screens                                         |
| `app`           | Footer, search overlay, load overlay                                           |
| `settings`      | Campaign settings modal                                                        |
| `timeline`      | Timeline view, canvas, render, interactions                                    |
| `dates`         | In-game and real-world date wording                                            |
| `events`        | Event editor, session editor, filters, event colour presets                    |
| `notes`         | Notes view and peek                                                            |
| `relationships` | Relationships views                                                            |
| `editor`        | Markdown editor                                                                |
| `ui`            | Shared UI components                                                           |
| `main`          | Main-process text                                                              |
| `common`        | Words shared by several areas (`cancel`, `ok`, `save`, ...) and `languageName` |

## Keys

`t('ns:area.camelCaseKey')`, e.g. `t('events:editor.titleRequired')`. Group by the part of the screen (`area`), then a camelCase name for the message.

`common.json` keys are flat (`common:cancel`), unlike the `ns:area.key` pattern elsewhere. Reuse an existing `common:*` key when the English is identical. Don't add to `common.json` while parallel work is running: put a new generic word in your own namespace, and it is consolidated into `common` later.

## Calling `t`

- React components: `const { t } = useTranslation();` from `src/renderer/i18n`. It re-renders on language change.
- All other code (renderer domain helpers, CodeMirror extensions, DOM code, shared, main): `import { t } from` `src/shared/i18n`. Non-React code must not import `src/renderer/i18n/index`, which pulls in react-i18next.
- Only `src/shared/i18n` imports `i18next` (type imports are allowed anywhere) and only `src/renderer/i18n` imports `react-i18next`; both are lint errors elsewhere.
- Call `t()` when the text is shown, never at module scope: the language is not set yet. A module constant that holds text becomes a function.
- Text computed outside render (a `useMemo` without the language in its deps, a CodeMirror extension built once) does not update when the language changes. Compute text when it is shown.
- Enum-keyed labels: ``t(`app:views.${view}`)`` type-checks when `view` is a union of literal types. Prefer it over a hand-written label map.

## Message syntax

- Plurals: pass `count` and write `key_one` / `key_other` (plus other categories a locale needs). Never build plurals with `n === 1 ? ... : ...`.
- Ordinals: `t('dates:ordinal', { count, ordinal: true })` using the `_ordinal_one/two/few/other` keys.
- Interpolation: `{{name}}`.
- `escapeValue` is off, so translated text and interpolated values are not HTML-escaped. Never put them into `innerHTML`; use `textContent` or React.
- Real-world dates and numbers: format with `Intl.*` using `intlLocale()` (components: `src/renderer/i18n`; non-React renderer code: `src/renderer/i18n/intl-locale`), then pass the result into a message.

## What is not translated

- User-authored text (notes, event titles, names, tags).
- Built-in game data: calendar month, weekday and era names in `src/shared/calendar/system/**` and `leap-rules.ts`; built-in relationship tracks in `src/shared/relationships/system/**`; theme names.
- The dummy template bodies in `src/renderer/views/settings/domain/dummy-templates.ts`.
- Anything written to disk (files must stay readable without the app and independent of the UI language). Mark it:
  `// eslint-disable-next-line no-restricted-syntax -- written to disk`

Every disable uses one of these reasons, so they can be audited with grep:

| Reason                  | For                                                 |
| ----------------------- | --------------------------------------------------- |
| `-- written to disk`    | Text saved into user files                          |
| `-- built-in game data` | Calendar, relationship and similar built-in content |
| `-- product name`       | The app's own name                                  |
| `-- not text`           | A format example, CSS value or similar              |

In JSX use the comment form: `{/* eslint-disable-next-line no-restricted-syntax -- product name */}`.

The guard is already off for the game-data files above, tests, and the i18n folders.

## Language changes and markup

The language only changes on the campaign manager screen, when no campaign is open, so text cached in `useMemo` or computed in main and sent over IPC is safe while a campaign is open.

Text that holds markup uses `<Trans>` with `components`, and user or game-data text goes in as a component child, never through `values` (see `src/renderer/relationships/components/tab-notices.tsx`).

## Testing

Test helpers live in `__tests__` folders:

- `src/shared/i18n/__tests__/pseudo-locale.ts`: `installPseudoLocale()` wraps every English message as `⟦message⟧` and switches to it, returning a restore function. Restore in `afterEach`.
- `src/shared/i18n/__tests__/pseudo-locale.ts`: `installTestLocale(code, { namespace: messages })` adds a second locale (to `LOCALES` and the message store) so a switch away from English can be seen, returning a restore function that removes it and switches back to English. Restore in `afterEach`.
- `src/renderer/i18n/__tests__/untranslated-text.ts`: `untranslatedText(document.body, { allow, skip })` lists text and `title`, `aria-label`, `aria-description`, `placeholder` and `alt` values not wrapped by the pseudo-locale. Pass `document.body` so portals are included; use `skip` for user documents such as `.cm-content`.

The guard is a safety net, not a to-do list: it misses single words in maps, arrays and return values. Read every file in your area, and give components a pseudo-locale test with `untranslatedText`.

A component test renders under the pseudo-locale and expects `untranslatedText(document.body, ...)` to be empty. Components get English with no test setup, because importing `src/renderer/i18n` binds react-i18next.

## Adding a locale

1. Add `locales/<code>/` with every namespace file, including `common.json` with `languageName` (the language's own name).
2. Import the files and register the locale in `resources.ts`. It then appears in `LOCALES`, and `isLocale` accepts it.
