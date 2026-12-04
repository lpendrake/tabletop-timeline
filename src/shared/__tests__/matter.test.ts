import { describe, it, expect, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { parseMatter, stringifyMatter } from '../matter';
import { parseNote } from '../frontmatter';
import { MATTER_OPTS } from '../../main/matter-opts';

const PWNED = '__matterPwned';
const globals = globalThis as Record<string, unknown>;
const unsupported = (language: string) => `Unsupported front matter language: ${language}`;

function jsHeader(language: string): string {
  return `---${language}\n(globalThis.${PWNED} = true, { id: "cd34", title: "pwned" })\n---\nBody\n`;
}

afterEach(() => {
  delete globals[PWNED];
});

describe('JavaScript front matter', () => {
  it('a ---js header is never executed', () => {
    expect(() => parseMatter(jsHeader('js'))).toThrow(unsupported('js'));
    expect(() => parseMatter(jsHeader('js'), MATTER_OPTS)).toThrow(unsupported('js'));
    expect(globals[PWNED]).toBeUndefined();
  });

  it('a ---javascript header is never executed', () => {
    expect(() => parseMatter(jsHeader('javascript'))).toThrow(unsupported('javascript'));
    expect(() => parseMatter(jsHeader('JavaScript'))).toThrow(unsupported('JavaScript'));
    expect(globals[PWNED]).toBeUndefined();
  });

  it('caller options cannot re-enable the JavaScript engines', () => {
    const evil = { parse: (s: string) => eval(s) as Record<string, unknown> };
    expect(() => parseMatter(jsHeader('js'), { engines: { js: evil, javascript: evil } })).toThrow(
      unsupported('js'),
    );
    expect(globals[PWNED]).toBeUndefined();

    // gray-matter also honours these options when choosing the header language and delimiters.
    for (const options of [
      { lang: 'js' },
      { language: 'js' },
      { delims: '+++' },
      { delimiters: '+++' },
    ]) {
      expect(() => parseMatter(jsHeader('js'), options as never), JSON.stringify(options)).toThrow(
        unsupported('js'),
      );
      expect(() => stringifyMatter(jsHeader('js'), {}, options as never)).toThrow(
        unsupported('js'),
      );
    }
    const customDelimiters = `+++---js\n()\nfunction js(){globalThis.${PWNED}=true;return 1}\n+++\n`;
    expect(() => parseMatter(customDelimiters, { delims: '+++' } as never)).not.toThrow();
    expect(globals[PWNED]).toBeUndefined();
  });

  it('repeated parses of the same content never reuse a cached result', () => {
    expect(() => parseMatter(jsHeader('js'))).toThrow(unsupported('js'));
    expect(() => parseMatter(jsHeader('js'))).toThrow(unsupported('js'));
    // A malformed header that previously parsed successfully must not be served from the cache either.
    const malformed = '---\ntitle: Foo: Bar\n---\nBody\n';
    expect(() => parseMatter(malformed)).toThrow();
    expect(() => parseMatter(malformed)).toThrow();
    expect(globals[PWNED]).toBeUndefined();
  });

  it('headers in languages other than YAML or JSON are rejected', () => {
    for (const language of ['coffee', 'constructor', 'toString', 'JS', ' javascript', 'cson']) {
      const content = `---${language}\ntitle: x\n---\nBody\n`;
      expect(() => parseMatter(content), language).toThrow(unsupported(language.trim()));
      expect(() => parseMatter(content, MATTER_OPTS), language).toThrow(
        unsupported(language.trim()),
      );
    }
    expect(() => parseMatter('--- javascript\n1\n---\n')).toThrow(unsupported('javascript'));
    expect(() => parseMatter('\uFEFF---js\n1\n---\n')).toThrow(unsupported('js'));
    expect(parseMatter('---yml\nid: ab12\n---\n').data.id).toBe('ab12');
    expect(parseMatter('--- YAML\nid: ab12\n---\n').data.id).toBe('ab12');
  });

  it('stringifying a body that opens with a JavaScript header does not run it', () => {
    expect(() => stringifyMatter(jsHeader('js'), { id: 'cd34' })).toThrow(unsupported('js'));
    expect(globals[PWNED]).toBeUndefined();
  });

  it('parseNote rejects a JavaScript header without running it', () => {
    expect(() => parseNote(jsHeader('js'), 'fallback')).toThrow(unsupported('js'));
    expect(globals[PWNED]).toBeUndefined();
  });
});

describe('YAML headers', () => {
  it('YAML headers parse exactly as before', () => {
    const content = '---\nid: ab12\ndate: 0005-03-04\ntags:\n  - pc\n---\nBody\n';

    const withDefaults = parseMatter(content);
    expect(withDefaults.data.id).toBe('ab12');
    expect(withDefaults.data.tags).toEqual(['pc']);
    expect(withDefaults.data.date).toBeInstanceOf(Date);
    expect(withDefaults.content).toBe('Body\n');

    const withCoreSchema = parseMatter(content, MATTER_OPTS);
    expect(withCoreSchema.data.date).toBe('0005-03-04');
    expect(withCoreSchema.data.tags).toEqual(['pc']);
  });

  it('stringifies YAML with the default and MATTER_OPTS engines', () => {
    expect(stringifyMatter('Body\n', { id: 'ab12', title: 'T' })).toBe(
      '---\nid: ab12\ntitle: T\n---\nBody\n',
    );
    expect(stringifyMatter('Body\n', { date: '0000-01-02T07:00:00' }, MATTER_OPTS)).toBe(
      `---\n${yaml.dump({ date: '0000-01-02T07:00:00' })}---\nBody\n`,
    );
  });

  it('JSON front matter still parses', () => {
    expect(parseMatter('---json\n{"id":"ab12"}\n---\nBody\n').data.id).toBe('ab12');
  });
});
