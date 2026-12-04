import matter from 'gray-matter';
import type { GrayMatterOption } from 'gray-matter';

// gray-matter picks a parser from the language named after the opening `---` and runs a
// `---js` / `---javascript` header with `eval`, which would let a note or event file run
// code in the Electron main process. This is the only module that imports gray-matter;
// every parse and stringify goes through the wrappers below, which accept only YAML and
// JSON headers and refuse everything else before gray-matter looks up an engine.
const SUPPORTED_LANGUAGES: ReadonlySet<string> = new Set(['yaml', 'yml', 'json']);

// Only `engines` reaches gray-matter: its `language`/`lang`/`delimiters`/`delims` options
// would change which header language it selects, so they are never accepted.
type MatterOptions = Pick<GrayMatterOption<string, MatterOptions>, 'engines'>;

/**
 * The language gray-matter would pick for `content`, found with gray-matter's own
 * detection: only when the (BOM-stripped) content opens with `---` and is not a longer
 * run of dashes, the trimmed text after the delimiter, else YAML.
 */
function frontMatterLanguage(content: string): string {
  const str = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  if (!str.startsWith('---') || str.charAt(3) === '-') return 'yaml';
  return matter.language(str).name || 'yaml';
}

function assertSupportedLanguage(language: string): void {
  if (!SUPPORTED_LANGUAGES.has(language.toLowerCase())) {
    throw new Error(`Unsupported front matter language: ${language}`);
  }
}

// Options are always passed (a fresh object holding only `engines`), which also keeps gray-matter's content-keyed
// result cache — only consulted when no options are given — out of the picture.
export function parseMatter(content: string, options: MatterOptions = {}) {
  assertSupportedLanguage(frontMatterLanguage(content));
  return matter(content, { engines: options.engines });
}

export function stringifyMatter(
  body: string,
  data: Record<string, unknown>,
  options: MatterOptions = {},
): string {
  // gray-matter parses a string body first, so a body that opens with a header is checked
  // too; the stringify language itself comes from the options.
  assertSupportedLanguage(frontMatterLanguage(body));
  return matter.stringify(body, data, { engines: options.engines });
}
