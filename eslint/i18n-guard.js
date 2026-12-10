// Lint guard for hard-coded user-facing text. See src/shared/i18n/AGENTS.md.
//
// IMPORTANT: flat config replaces a rule's options for every matching config object, it does not
// merge them. Every `no-restricted-syntax` selector therefore lives in the single object below, and
// any other `no-restricted-syntax` config for the same files would silently replace the guard.

const GENERAL_MESSAGE =
  "User-facing text comes from src/shared/i18n/locales via t('ns:key'). For text written to disk or built-in game data, disable with a `-- reason`. See src/shared/i18n/AGENTS.md.";

const LETTER = '[value=/\\p{L}/u]:not([value=/^#[0-9a-fA-F]{3,8}$/])';
const TEMPLATE_LETTER = 'TemplateElement[value.raw=/\\p{L}/u]';
// Strings passed to a function, compared, switched on or used as a type or module path are not shown as text.
const NOT_NON_TEXT_CONTEXT =
  ':not(:matches(CallExpression, NewExpression, SwitchCase, TSLiteralType, ImportDeclaration, ExportAllDeclaration, ExportNamedDeclaration, BinaryExpression[operator=/^[!=]==?$/]) > Literal)';
const NOT_PROPERTY_KEY = ':not(Property > Literal.key)';

const UI_NAME =
  '(title|placeholder|alt|label|description|message|heading|hint|tooltip|[a-z]+(Label|Text|Title|Message|Placeholder|Hint|Tooltip|Description|Heading))';
// Option objects passed to a call (t() options, Intl options) hold settings, not text, unless the property is a UI one.
const NOT_CALL_OPTION = `:not(:matches(CallExpression, NewExpression) > ObjectExpression > Property:not([key.name=/^${UI_NAME}$/]) > Literal)`;
const TEXT = `:matches(Literal${LETTER}${NOT_NON_TEXT_CONTEXT}${NOT_PROPERTY_KEY}${NOT_CALL_OPTION}, ${TEMPLATE_LETTER})`;
const ARIA_NAME = 'aria-(label|description|placeholder|roledescription|valuetext)';
const DOM_TEXT_PROPERTY = '(textContent|innerText|innerHTML|title|placeholder|alt|ariaLabel)';

const JSX_PARENT = ':matches(JSXElement, JSXFragment)';

const userFacingTextSelectors = [
  `JSXText${LETTER}`,
  `${JSX_PARENT} > JSXExpressionContainer > Literal${LETTER}`,
  `${JSX_PARENT} > JSXExpressionContainer > :matches(ConditionalExpression, LogicalExpression) > Literal${LETTER}`,
  `${JSX_PARENT} > JSXExpressionContainer > TemplateLiteral > ${TEMPLATE_LETTER}`,
  `JSXAttribute[name.name=/^(${UI_NAME}|${ARIA_NAME})$/] ${TEXT}`,
  `Property[key.name=/^(${UI_NAME}|detail|info)$/] ${TEXT}`,
  `AssignmentExpression[left.property.name=/^${DOM_TEXT_PROPERTY}$/] ${TEXT}`,
  `CallExpression[callee.property.name="setAttribute"][arguments.0.value=/^(title|placeholder|alt|aria-label)$/][arguments.1.type="Literal"][arguments.1.value=/\\p{L}/u]`,
];

const SENTENCE = '/^["“(]?\\p{Lu}[\\p{Ll}-]*[ ,.!?…:]+["“]?\\p{L}/u';
// A template's first part may end where the interpolation starts: `Deleted ${name}`.
const TEMPLATE_SENTENCE = '/^["“(]?\\p{Lu}[\\p{Ll}-]*([ ,.!?…:]+["“]?\\p{L}| ["“]?$)/u';
const NOT_IN_NON_TEXT_CONTEXT = [
  ':not(:matches(ImportDeclaration, ExportAllDeclaration, ExportNamedDeclaration, SwitchCase, TSLiteralType, NewExpression, BinaryExpression[operator=/^[!=]==?$/]) > *)',
  ':not(CallExpression[callee.object.name="console"] *)',
  ':not(NewExpression *)',
  NOT_PROPERTY_KEY,
  ':not(JSXAttribute[name.name=/^(className|style|data-testid)$/] *)',
].join('');

const sentenceSelectors = [
  `Literal[value=${SENTENCE}]${NOT_IN_NON_TEXT_CONTEXT}`,
  `TemplateElement[value.raw=${TEMPLATE_SENTENCE}]${NOT_IN_NON_TEXT_CONTEXT}`,
];

const restrictedSyntax = [
  { selector: userFacingTextSelectors.join(', '), message: GENERAL_MESSAGE },
  {
    selector: sentenceSelectors.join(', '),
    message: `This looks like a sentence. ${GENERAL_MESSAGE}`,
  },
  {
    selector:
      'ConditionalExpression[test.operator=/^[!=]==?$/][test.right.value=1][consequent.value=type(string)][alternate.value=type(string)]',
    message: 'Use an i18next plural (count) instead of a hand-built plural.',
  },
  {
    selector:
      'CallExpression:matches([callee.name="t"],[callee.property.name="t"]):not(:function *)',
    message: "Call t() when the text is shown, not at module load: the language isn't set yet.",
  },
  {
    selector:
      'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]:not([right.type="Literal"]):not([right.type="TemplateLiteral"][right.expressions.length=0])',
    message: "Don't build HTML from text: translated text isn't escaped. Use textContent or React.",
  },
];

const guardedFiles = ['src/**/*.{ts,tsx,cts}'];

const unguardedFiles = [
  '**/__tests__/**',
  '**/*.test.*',
  'src/shared/calendar/system/**',
  'src/shared/calendar/leap-rules.ts',
  'src/shared/relationships/system/**',
  'src/renderer/views/settings/domain/dummy-templates.ts',
  'src/shared/i18n/**',
  'src/renderer/i18n/**',
];

/** Hard-coded text is reported as an error in guarded files and switched off in unguarded ones. */
export const i18nGuardConfigs = [
  {
    files: guardedFiles,
    rules: { 'no-restricted-syntax': ['error', ...restrictedSyntax] },
  },
  {
    files: unguardedFiles,
    rules: { 'no-restricted-syntax': 'off' },
  },
];

/** Value imports of i18next belong in src/shared/i18n; type imports are allowed anywhere. */
export const i18nextImportPattern = {
  group: ['i18next', 'i18next/**'],
  allowTypeImports: true,
  message: 'Import t / i18n from src/shared/i18n (or src/renderer/i18n) instead of i18next.',
};

/** react-i18next is bound to the shared instance once, in src/renderer/i18n. */
export const reactI18nextImportPattern = {
  group: ['react-i18next', 'react-i18next/**'],
  message: 'Import useTranslation from src/renderer/i18n so it is bound to the shared instance.',
};
