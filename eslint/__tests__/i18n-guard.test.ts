import { describe, expect, it } from 'vitest';
import { ESLint, Linter } from 'eslint';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import { i18nGuardConfigs } from '../i18n-guard.js';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const linter = new Linter({ configType: 'flat' });
const config = [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  ...i18nGuardConfigs,
] as Linter.Config[];

function messages(code: string, filename = 'src/renderer/example.tsx'): string[] {
  const results = linter.verify(code, config, { filename });
  const fatal = results.filter((m) => m.fatal);
  if (fatal.length > 0) throw new Error(`Snippet does not parse: ${fatal[0].message}\n${code}`);
  return results.filter((m) => m.ruleId === 'no-restricted-syntax').map((m) => m.message);
}

const GENERAL = 'User-facing text comes from src/shared/i18n/locales';

const shouldFlag: [string, string, string][] = [
  ['JSX text', 'const a = <p>Hello there</p>;', GENERAL],
  ['JSX expression string', "const a = <p>{'Hello'}</p>;", GENERAL],
  ['JSX conditional string', "const a = <p>{ok ? 'Yes' : 'No'}</p>;", GENERAL],
  ['JSX logical string', "const a = <p>{name || 'Unnamed'}</p>;", GENERAL],
  ['JSX template text', 'const a = <p>{`Total: ${n}`}</p>;', GENERAL],
  ['title attribute', 'const a = <button title="Save the file" />;', GENERAL],
  ['placeholder attribute', 'const a = <input placeholder="Search" />;', GENERAL],
  ['aria-label attribute', 'const a = <button aria-label="Close" />;', GENERAL],
  ['custom Label prop', 'const a = <Field submitLabel="Go" />;', GENERAL],
  ['conditional in attribute', "const a = <b title={on ? 'Hide' : 'Show'} />;", GENERAL],
  ['label property', "const item = { label: 'Open' };", GENERAL],
  ['message property', "const err = { message: 'Failed' };", GENERAL],
  ['template in title property', 'const x = { title: `Delete ${name}` };', GENERAL],
  ['textContent assignment', "el.textContent = 'Loading';", GENERAL],
  ['title assignment', "el.title = 'Drag me';", GENERAL],
  ['setAttribute', "el.setAttribute('aria-label', 'Close');", GENERAL],
  [
    'sentence in a call argument',
    "showToast('Could not save the file.');",
    'looks like a sentence',
  ],
  [
    'sentence in a return',
    "function f() { return 'Title is required.'; }",
    'looks like a sentence',
  ],
  [
    'sentence in a template',
    'const s = `Failed to create directory: ${e}`;',
    'looks like a sentence',
  ],
  ['hand-built plural', "const s = n === 1 ? '' : 's';", 'hand-built plural'],
  [
    'sentence with a hyphenated start',
    "const s = 'In-game time overlaps another session.';",
    'looks like a sentence',
  ],
  ['sentence template ending in a space', 'const s = `Deleted ${name}`;', 'looks like a sentence'],
  [
    'sentence template with quotes',
    'const s = `Folder "${x}" already exists`;',
    'looks like a sentence',
  ],
  ['confirm() message property', "confirm({ message: 'Delete this?' });", GENERAL],
  ['context menu label', "const m = [{ label: 'Open' }];", GENERAL],
  ['dialog title', "const d = { title: 'Rename' };", GENERAL],
  ['plural with count word', "const s = count === 1 ? 'entry' : 'entries';", 'hand-built plural'],
  ['hand-built plural with !=', "const s = n !== 1 ? 'items' : 'item';", 'hand-built plural'],
  [
    'module-scope t()',
    "import { t } from './x';\nconst LABEL = t('common:cancel');",
    'not at module load',
  ],
  [
    'module-scope i18n.t()',
    "import { i18n } from './x';\nconst LABEL = i18n.t('common:cancel');",
    'not at module load',
  ],
  ['dynamic innerHTML', 'el.innerHTML = `<b>${name}</b>`;', "isn't escaped"],
  ['innerHTML from t()', "el.innerHTML = t('common:cancel');", "isn't escaped"],
  ['outerHTML from a variable', 'el.outerHTML = html;', "isn't escaped"],
];

const mustNotFlag: [string, string][] = [
  ['t() argument', "function f() { return t('common:cancel'); }"],
  [
    't() argument in JSX',
    "const A = () => <button title={t('common:close')}>{t('common:cancel')}</button>;",
  ],
  [
    't() with a sentence-like fallback key',
    "function f() { return t('app:save.done', { count: 2 }); }",
  ],
  ['class names', 'const a = <div className="panel header" />;'],
  ['class name conditional', "const a = <div className={on ? 'panel active' : 'panel'} />;"],
  ['test ids', 'const a = <div data-testid="save-button" />;'],
  ['style value', "const a = <div style={{ color: 'red', fontFamily: 'Inter' }} />;"],
  ['import source', "import x from 'some-package';"],
  ['export source', "export { y } from './some-module';"],
  ['dynamic import', "const m = import('./lazy-module');"],
  ['string comparison', "if (kind === 'timeline') run();"],
  ['sentence-like comparison', "if (text === 'Hello there, friend') run();"],
  ['switch case label', "switch (k) { case 'Open': break; case 'Hello there': break; }"],
  ['TS literal type', "type Mode = 'edit' | 'view'; const m: 'Hello there' = x;"],
  ['Error message', "throw new Error('Something went wrong here.');"],
  ['Response body', "const r = new Response('Not found, sorry.');"],
  ['console argument', "console.warn('Something odd happened.');"],
  ['console error with template', 'console.error(`Failed to load ${name}.`);'],
  ['number literals', 'const n = 3; const m = n + 1;'],
  ['empty and symbol strings', "const a = <p>{'·'}</p>; const b = { label: '' };"],
  ['non-UI property', "const x = { kind: 'timeline', id: 'abc' };"],
  [
    't() context option in a title',
    "const A = () => <b title={t('events:x', { context: 'female' })} />;",
  ],
  [
    'toLocaleString option in a title',
    "const a = <b title={d.toLocaleString(intlLocale(), { dateStyle: 'full' })} />;",
  ],
  [
    'Intl option in a title',
    "const a = <b title={new Intl.DateTimeFormat(loc, { month: 'long' }).format(d)} />;",
  ],
  ['t() option in a label property', "const f = () => ({ label: t('k', { name: 'x' }) });"],
  [
    'Intl option in a label property',
    "const x = { label: new Intl.NumberFormat(loc, { style: 'percent' }).format(n) };",
  ],
  ['hex colour tokens', "const theme = { dimLabel: '#888', codeText: '#d4d4d8' };"],
  ['hex colour in a UI-named attribute', 'const a = <input placeholder="#c43" />;'],
  ['numeric plural-like conditional', 'const x = n === 1 ? 0 : 8;'],
  ['boolean plural-like conditional', 'const x = n === 1 ? true : false;'],
  ['static innerHTML', "el.innerHTML = '';"],
  ['key as text', "const o = { 'Hello there': 1 };"],
];

const unguardedFiles = [
  'src/renderer/example.test.tsx',
  'src/renderer/__tests__/example.tsx',
  'src/shared/calendar/system/gregorian.ts',
  'src/shared/calendar/leap-rules.ts',
  'src/shared/relationships/system/tracks.ts',
  'src/renderer/views/settings/domain/dummy-templates.ts',
  'src/shared/i18n/index.ts',
  'src/renderer/i18n/index.ts',
];

describe('i18n lint guard', () => {
  it("The repository's eslint config applies the guard and forbids importing i18next in the renderer", async () => {
    const eslint = new ESLint({ cwd: repoRoot });
    const [jsx] = await eslint.lintText('const a = <div>Hello</div>;', {
      filePath: 'src/renderer/x.tsx',
    });
    expect(jsx.messages.some((m) => m.ruleId === 'no-restricted-syntax')).toBe(true);
    const [imp] = await eslint.lintText("import i18next from 'i18next';\nvoid i18next;", {
      filePath: 'src/renderer/x.ts',
    });
    const restricted = imp.messages.filter(
      (m) => m.ruleId === '@typescript-eslint/no-restricted-imports',
    );
    expect(restricted.map((m) => m.severity)).toEqual([2]);
  });

  it('Lint guard flags hard-coded JSX text, UI attributes and properties, sentences, hand-built plurals, module-scope t() and dynamic innerHTML', () => {
    for (const [name, code, expected] of shouldFlag) {
      const found = messages(code);
      expect(
        found.some((m) => m.includes(expected)),
        `${name}: expected a message containing "${expected}", got ${JSON.stringify(found)}`,
      ).toBe(true);
    }
  });

  it('Lint guard ignores t() arguments, class names, test ids, imports, comparisons, case labels and Error messages', () => {
    for (const [name, code] of mustNotFlag) {
      expect(messages(code), name).toEqual([]);
    }
  });

  it('Lint guard is switched off for tests, built-in game data and the i18n modules', () => {
    for (const filename of unguardedFiles) {
      expect(
        messages("const a = 'Hello there, friend'; el.innerHTML = x;", filename),
        filename,
      ).toEqual([]);
    }
  });

  it('Lint guard reports warnings, not errors, while strings are being extracted', () => {
    const [result] = linter.verify('const a = <p>Hello there</p>;', config, {
      filename: 'src/renderer/example.tsx',
    });
    expect(result.severity).toBe(1);
  });
});
