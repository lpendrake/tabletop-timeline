import { describe, it, expect } from 'vitest';
import {
  indentListItems,
  leaveList,
  outdentListItems,
  toggleBulletList,
  toggleOrderedList,
} from '../lists';

type Shift = typeof indentListItems;
type Toggle = typeof toggleBulletList;

/** Splits `marked` into text and selection, where `|` is a caret and `[`…`]` a selected range. */
function unmark(marked: string) {
  const caret = marked.indexOf('|');
  const open = marked.indexOf('[');
  const close = marked.indexOf(']');
  const text = marked.replace(/[|[\]]/g, '');
  return caret >= 0 ? { text, from: caret, to: caret } : { text, from: open, to: close - 1 };
}

/** Runs `shift` on `marked`; returns the new text. */
function run(shift: Shift, marked: string): string | null {
  const { text, from, to } = unmark(marked);
  return shift(text, [{ from, to }]);
}

/** Runs `toggle` on `marked`; returns the new text. */
function toggled(toggle: Toggle, marked: string): string {
  const { text, from, to } = unmark(marked);
  return toggle(text, from, to).text;
}

const indent = (marked: string) => run(indentListItems, marked);
const outdent = (marked: string) => run(outdentListItems, marked);
const lines = (...rows: string[]) => rows.join('\n');
const bullet = (marked: string) => toggled(toggleBulletList, marked);
const numbered = (marked: string) => toggled(toggleOrderedList, marked);

describe('indentListItems', () => {
  it("Tab on the second item nests it under the first as item 1, aligned under the first item's text", () => {
    expect(indent('1. a\n2. b|')).toBe('1. a\n   1. b');
  });

  it('Items after a nested item count on from the item above it', () => {
    expect(indent('1. a\n2. b|\n3. c')).toBe('1. a\n   1. b\n2. c');
  });

  it('Tab adds an item to the end of the nested list its previous item already has', () => {
    expect(indent('1. a\n   1. b\n2. c|')).toBe('1. a\n   1. b\n   2. c');
  });

  it('An empty item just made by Enter nests as 1.', () => {
    expect(indent('1. a\n2. |')).toBe('1. a\n   1. ');
  });

  it("A nested item lines up with its parent's text for wide numbers, bullets and bullets under numbers", () => {
    expect(indent('10. a\n11. b|')).toBe('10. a\n    1. b');
    expect(indent('- a\n- b|')).toBe('- a\n  - b');
    expect(indent('1. a\n- b|')).toBe('1. a\n   - b');
    expect(indent('1.  a\n2. b|')).toBe('1.  a\n    1. b');
  });

  it("An item's own children, continuation lines and fenced code move with it", () => {
    const text = lines(
      '1. a',
      '2. b|',
      '   continued',
      '   - child',
      '   ```',
      '   code',
      '   ```',
    );
    expect(indent(text)).toBe(
      lines(
        '1. a',
        '   1. b',
        '      continued',
        '      - child',
        '      ```',
        '      code',
        '      ```',
      ),
    );
  });

  it('Tab on the first item of a list changes nothing', () => {
    expect(indent('1. a|\n2. b')).toBe('1. a\n2. b');
  });

  it('A new nested list keeps the ) delimiter', () => {
    expect(indent('1) a\n2) b|')).toBe('1) a\n   1) b');
  });

  it('A list starting at 5 keeps its first number', () => {
    expect(indent('5. a\n6. b|\n7. c')).toBe('5. a\n   1. b\n6. c');
  });

  it("An item joining a nested list takes that list's marker", () => {
    expect(indent('1. a\n   - b\n2. c|')).toBe('1. a\n   - b\n   - c');
    expect(indent('- a\n  1. b\n- c|')).toBe('- a\n  1. b\n  2. c');
  });

  it('A list numbered all 1. keeps that numbering', () => {
    expect(indent('1. a\n1. b|\n1. c')).toBe('1. a\n   1. b\n1. c');
  });

  it('A number gaining a digit keeps its children attached', () => {
    expect(indent('1. a\n   9. b\n2. c|\n   text')).toBe('1. a\n   9. b\n   10. c\n       text');
    // ...and losing one when the items below count down.
    expect(indent('8. a\n9. b|\n10. c\n    text')).toBe('8. a\n   1. b\n9. c\n   text');
  });

  it('Several selected items nest together as one list', () => {
    expect(indent('1. a\n[2. b\n3. c]')).toBe('1. a\n   1. b\n   2. c');
  });

  it('Selecting a parent and its child moves the child once, with its parent', () => {
    expect(indent('1. a\n[2. b\n   1. c]')).toBe('1. a\n   1. b\n      1. c');
  });

  it("Nothing moves when the first selected item can't move", () => {
    expect(indent('[1. a\n2. b]')).toBe('1. a\n2. b');
  });

  it('Non-list lines, code inside a list and quoted code are left to normal indentation', () => {
    expect(indent('hello|')).toBeNull();
    expect(indent('1. a\n   continued|')).toBeNull();
    expect(indent('- a\n  ```\n  - b|\n  ```')).toBeNull();
    expect(indent('> ```\n> - b|\n> ```')).toBeNull();
    expect(outdent('hello|')).toBeNull();
  });

  it('An item joining a nested list with ) delimiters takes the next number with )', () => {
    expect(indent('1) a\n   1) b\n2) c|')).toBe('1) a\n   1) b\n   2) c');
  });

  it('Blank lines inside a loose item stay empty when the item moves', () => {
    expect(indent('1. a\n2. b|\n\n   more\n\n   last')).toBe(
      '1. a\n   1. b\n\n      more\n\n      last',
    );
    expect(outdent('1. a\n   1. b|\n\n      more\n\n      last')).toBe(
      '1. a\n2. b\n\n   more\n\n   last',
    );
  });

  it("Tabs inside an item's code block are kept when the item moves", () => {
    const code = (pad: string) => `${pad}\`\`\`make\n${pad}all:\n${pad}\techo hi\n${pad}\`\`\``;
    expect(indent(`- a\n- b|\n${code('  ')}`)).toBe(`- a\n  - b\n${code('    ')}`);
    expect(outdent(`- a\n  - b|\n${code('    ')}`)).toBe(`- a\n- b\n${code('  ')}`);
  });
});

describe('outdentListItems', () => {
  it('Shift+Tab moves a nested item out to follow its parent, numbered after it', () => {
    expect(outdent('1. a\n   1. b|\n2. c')).toBe('1. a\n2. b\n3. c');
  });

  it("Shift+Tab turns the items below into the moved item's own list starting at 1", () => {
    expect(outdent('1. a\n   1. b|\n   2. c\n   3. d')).toBe('1. a\n2. b\n   1. c\n   2. d');
  });

  it("Shift+Tab brings the item's children along, re-aligned under its new text", () => {
    expect(outdent('9. a\n   1. b|\n      text\n      - child')).toBe(
      '9. a\n10. b\n    text\n    - child',
    );
  });

  it('A nested bullet moved out under a numbered list takes the next number', () => {
    expect(outdent('1. a\n   - b|')).toBe('1. a\n2. b');
    expect(outdent('- a\n  1. b|')).toBe('- a\n- b');
  });

  it('Shift+Tab on a top-level item changes nothing', () => {
    expect(outdent('1. a\n2. b|')).toBe('1. a\n2. b');
  });

  it('Shift+Tab on several nested items moves them all out in order', () => {
    expect(outdent('1. a\n   [1. b\n   2. c]\n2. d')).toBe('1. a\n2. b\n3. c\n4. d');
  });

  it('Shift+Tab moves an item that has its own nested list out, and the items below join that list', () => {
    expect(outdent('1. a\n   1. b|\n      1. x\n   2. c\n   3. d')).toBe(
      '1. a\n2. b\n   1. x\n   2. c\n   3. d',
    );
  });
});

describe('toggleBulletList and toggleOrderedList', () => {
  it('A plain line becomes a bullet or a numbered item, and back', () => {
    expect(toggleBulletList('foo', 0, 3).text).toBe('- foo');
    expect(toggleBulletList('- foo', 0, 5).text).toBe('foo');
    expect(toggleOrderedList('foo', 0, 3).text).toBe('1. foo');
    expect(toggleOrderedList('1. foo', 0, 6).text).toBe('foo');
  });

  it('Several plain lines become one list, and a whole list goes back to plain lines', () => {
    expect(toggleBulletList('foo\nbar\nbaz', 0, 11).text).toBe('- foo\n- bar\n- baz');
    expect(toggleBulletList('- foo\n- bar\n- baz', 0, 17).text).toBe('foo\nbar\nbaz');
    expect(toggleOrderedList('foo\nbar\nbaz', 0, 11).text).toBe('1. foo\n2. bar\n3. baz');
    expect(toggleOrderedList('1. foo\n2. bar\n3. baz', 0, 20).text).toBe('foo\nbar\nbaz');
  });

  it('A caret on an empty line starts an empty item', () => {
    expect(bullet('1. a\n|')).toBe('1. a\n- ');
    expect(numbered('1. a\n|')).toBe('1. a\n2. ');
  });

  it('Numbering past 9 keeps indented lines and nested lists with their item', () => {
    const rows = Array.from({ length: 12 }, (_, i) => [
      `item${i + 1}`,
      `   a${i + 1}`,
      `   b${i + 1}`,
    ]);
    const text = rows.flat().join('\n');
    const expected = rows.flatMap(([item, a, b], i) => {
      const pad = ' '.repeat(i < 9 ? 3 : 4);
      return [`${i + 1}. ${item}`, `${pad}1. ${a.trim()}`, `${pad}2. ${b.trim()}`];
    });
    expect(toggleOrderedList(text, 0, text.length).text).toBe(expected.join('\n'));
  });

  it('Lines that turn into items once the lines above have markers are not given a second marker', () => {
    expect(bullet('[foo\n    - p]')).toBe('- foo\n    - p');
    expect(numbered('[intro\n2. second]')).toBe('1. intro\n2. second');
  });

  it('A mixed selection makes every line a bullet without doubling existing bullets', () => {
    expect(bullet('[- foo\nbar]')).toBe('- foo\n- bar');
  });

  it('A nested numbered item becomes a bullet at the same indentation', () => {
    expect(bullet('1. a\n   1. b|')).toBe('1. a\n   - b');
  });

  it("Removing a nested item's marker keeps its text lined up under the item above", () => {
    expect(numbered('1. a\n   1. b|')).toBe('1. a\n   b');
    expect(numbered('1. a\n   1. b\n   2. c|\n   3. d')).toBe('1. a\n   1. b\n      c\n   2. d');
  });

  it('Removing a marker mid-list keeps the text lined up under the item above and the numbers below count on', () => {
    expect(numbered('1. a\n2. b|\n3. c')).toBe('1. a\n   b\n2. c');
    expect(numbered('1. a\n   1. b|\n   2. c')).toBe('1. a\n   b\n   1. c');
  });

  it('Removing the markers from a run of items lines them all up under the nearest item that keeps its marker', () => {
    const text = '1. a\n2. b\n3. c\n4. d';
    expect(toggleOrderedList(text, text.indexOf('b'), text.indexOf('c')).text).toBe(
      '1. a\n   b\n   c\n2. d',
    );
    expect(numbered('[1. a\n2. b]\n3. c')).toBe('a\nb\n1. c');
  });

  it("Removing a whole list leaves plain lines at the list's indentation", () => {
    expect(bullet('[- a\n- b\n- c]')).toBe('a\nb\nc');
    expect(numbered('[1. a\n5. b]')).toBe('a\nb');
    expect(bullet('[  - a\n  - b]')).toBe('  a\n  b');
  });

  it('An indented line gets its marker after its indentation', () => {
    expect(numbered('   foo|')).toBe('   1. foo');
    expect(bullet('   foo|')).toBe('   - foo');
  });

  it('Switching a nested numbered list to bullets keeps every level nested, even past 9', () => {
    expect(bullet('[9. a\n   1. b\n   2. c\n10. d]')).toBe('- a\n  - b\n  - c\n- d');
    const rows = Array.from({ length: 10 }, (_, i) => [`- item${i + 1}`, `  - child${i + 1}`]);
    const expected = Array.from({ length: 10 }, (_, i) => [
      `${i + 1}. item${i + 1}`,
      `${' '.repeat(i < 9 ? 3 : 4)}1. child${i + 1}`,
    ]);
    const text = rows.flat().join('\n');
    expect(toggleOrderedList(text, 0, text.length).text).toBe(expected.flat().join('\n'));
    const numberedText = expected.flat().join('\n');
    expect(toggleBulletList(numberedText, 0, numberedText.length).text).toBe(text);
  });

  it('A numbered item switched to a bullet restarts the numbers below it at 1 so they stay a list', () => {
    expect(bullet('1. a\n2. b|\n3. c')).toBe('1. a\n- b\n1. c');
  });

  it('* and + bullets and ) numbers are recognised', () => {
    expect(bullet('[* a\n+ b]')).toBe('a\nb');
    expect(numbered('[1) a\n2) b]')).toBe('a\nb');
    expect(bullet('[1) a\n- b]')).toBe('- a\n- b');
    expect(numbered('[* a\n+ b]')).toBe('1. a\n2. b');
  });

  it("An item's indented text lines stay part of it", () => {
    expect(bullet('[1. a\n   continued\n2. b]')).toBe('- a\n  continued\n- b');
    expect(numbered('[1. a\n   continued\n2. b]')).toBe('a\n   continued\nb');
    expect(bullet('[9. a\n10. b\n    child]')).toBe('- a\n- b\n  child');
  });

  it('Blank lines and code blocks in the selection are left alone', () => {
    expect(bullet('[foo\n\nbar]')).toBe('- foo\n\n- bar');
    expect(bullet('[foo\n```\ncode\n```\nbar]')).toBe('- foo\n```\ncode\n```\n- bar');
  });

  it('A nested bullet becomes item 1 of its own nested list', () => {
    expect(numbered('1. a\n   - b|')).toBe('1. a\n   1. b');
    expect(numbered('[- a\n  - b\n  - c\n- d]')).toBe('1. a\n   1. b\n   2. c\n2. d');
  });

  it('An indented line under a numbered item becomes item 1 of a nested list', () => {
    expect(numbered('1. a\n   foo|')).toBe('1. a\n   1. foo');
    expect(numbered('1. a\n   b|')).toBe('1. a\n   1. b');
  });

  it('Plain lines at several indents are numbered per nested list', () => {
    expect(numbered('[foo\n   bar\n   baz\nqux]')).toBe('1. foo\n   1. bar\n   2. baz\n2. qux');
    expect(numbered('[a\n   b\n      c\n   d\ne]')).toBe(
      '1. a\n   1. b\n      1. c\n   2. d\n2. e',
    );
  });

  it('A line joining a numbered list takes the next number and the items below count on', () => {
    expect(numbered('1. a\nfoo|\n2. b')).toBe('1. a\n2. foo\n3. b');
  });

  it('Mixed bullets, numbers and plain lines become one numbered list', () => {
    expect(numbered('- a|\n1. b\n2. c')).toBe('1. a\n2. b\n3. c');
    expect(numbered('[- a\n1. b\nc]')).toBe('1. a\n2. b\n3. c');
    expect(numbered('[foo\n- a\n1. b]')).toBe('1. foo\n2. a\n3. b');
    const eleven = 'abcdefghijk'.split('').join('\n');
    expect(toggleOrderedList(eleven, 0, eleven.length).text).toBe(
      '1. a\n2. b\n3. c\n4. d\n5. e\n6. f\n7. g\n8. h\n9. i\n10. j\n11. k',
    );
  });

  it('The result selects the whole toggled lines', () => {
    const text = 'x\nfoo\nbar\ny';
    const added = toggleBulletList(text, 3, 7);
    expect(added.text).toBe('x\n- foo\n- bar\ny');
    expect(added.text.slice(added.from, added.to)).toBe('- foo\n- bar');
    const removed = toggleBulletList(added.text, added.from, added.to);
    expect(removed.text).toBe(text);
    expect(removed.text.slice(removed.from, removed.to)).toBe('foo\nbar');
  });
});

describe('toggleBulletList and toggleOrderedList edge cases', () => {
  const whole = (toggle: Toggle, text: string) => toggle(text, 0, text.length).text;

  it('Removing the first items of a list makes the next item 1 whatever its number', () => {
    const text = '1. a\n2. b\n5. c';
    expect(toggleOrderedList(text, 0, 9).text).toBe('a\nb\n1. c');
    expect(numbered('1. a|\n3. b')).toBe('a\n1. b');
  });

  it('A line that reads like an item but is paragraph text gets its marker replaced, not doubled', () => {
    expect(bullet('[intro\n2. a\n3. b]')).toBe('- intro\n- a\n- b');
    expect(numbered('[intro\n- a\n- b]')).toBe('1. intro\n2. a\n3. b');
  });

  it('Removed text lines up under the item that owns the line above', () => {
    expect(bullet('- a\n  - x\n- |b')).toBe('- a\n  - x\n    b');
    expect(bullet('- a\n  - x\n[- b\n- c]')).toBe('- a\n  - x\n    b\n    c');
    expect(bullet('- a\n  - x\n    para\n- |b')).toBe('- a\n  - x\n    para\n    b');
  });

  it('Always restarts the first item after a numbered item switched to a bullet at 1', () => {
    expect(bullet('1. a\n2. b|\n2. c')).toBe('1. a\n- b\n1. c');
  });

  it('Removing every marker of a spaced-out list nested three deep leaves no code block', () => {
    expect(whole(toggleBulletList, '- a\n\n  - b\n\n    - c')).toBe('a\n\nb\n\nc');
  });

  it('A selection ending at the start of the next line leaves that line alone', () => {
    expect(toggleBulletList('foo\nbar\nbaz', 0, 4).text).toBe('- foo\nbar\nbaz');
  });

  it('A click in code changes nothing and keeps the selection', () => {
    const code = '```\ncode\n```';
    expect(toggleBulletList(code, 5, 5)).toEqual({ text: code, from: 5, to: 5 });
    const quotedCode = '> ```\n> code\n> ```';
    expect(toggleOrderedList(quotedCode, 10, 10)).toEqual({ text: quotedCode, from: 10, to: 10 });
  });

  it("Removing an item's marker keeps its own indented lines part of its text", () => {
    expect(numbered('1. Step |one\n\n    Details here\n2. Step two')).toBe(
      'Step one\n\n Details here\n1. Step two',
    );
    expect(bullet('- |a\n    - b')).toBe('a\n  - b');
  });

  it("Removing a first item's marker keeps its nested items where they were, like Backspace", () => {
    expect(bullet('- |a\n  - b')).toBe('a\n  - b');
    expect(bullet('- |a\n  - b\n    - c')).toBe('a\n  - b\n    - c');
  });

  it('A paragraph line starting like a marker has that marker replaced when it becomes an item', () => {
    expect(bullet('foo\n[1987. was a year]')).toBe('foo\n- was a year');
    expect(numbered('- a\n[2003) draft]')).toBe('- a\n1. draft');
  });

  it('A nested line that becomes the first of its list is numbered 1', () => {
    expect(numbered('bar\n[2. e\n   2. n]')).toBe('bar\n1. e\n   1. n');
  });

  it('A removed line under a quoted list does not become a code block', () => {
    expect(bullet('> - q\nfoo\n\n- |b')).toBe('> - q\nfoo\n\nb');
  });

  it('A number losing a digit keeps the items nested after it nested', () => {
    expect(whole(toggleOrderedList, '# head\n# head\n10. h\n   - o')).toBe(
      '1. # head\n2. # head\n3. h\n   1. o',
    );
  });
});

describe('Tab and lazy lines', () => {
  it('A renumbered item keeps its lazy lines, and an item changing nesting moves them', () => {
    expect(indent('8. a\n9. b|\n10. c\n  lazy')).toBe('8. a\n   1. b\n9. c\n  lazy');
    expect(indent('1. a\n2. b|\nlazy')).toBe('1. a\n   1. b\n   lazy');
  });
});

describe('toggleBulletList and toggleOrderedList speed', () => {
  it('Toggling every line of a 400-line note finishes quickly', () => {
    const rows: string[] = [];
    for (let i = 0; rows.length < 400; i++) {
      rows.push(
        `Paragraph ${i}`,
        `- item ${i}`,
        `  - nested ${i}`,
        `1. step ${i}`,
        `   1. sub ${i}`,
        '',
      );
    }
    const text = rows.slice(0, 400).join('\n');
    for (const toggle of [toggleBulletList, toggleOrderedList]) {
      const started = performance.now();
      const on = toggle(text, 0, text.length);
      const off = toggle(on.text, on.from, on.to);
      expect(on.text.split('\n')).toHaveLength(400);
      expect(off.text.split('\n')).toHaveLength(400);
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });
});

describe('leaveList', () => {
  /** Runs `leaveList` on `marked` (caret `|`); returns the result with the caret marked again, or null. */
  function left(marked: string): string | null {
    // Not `unmark`: a task box's brackets would read as a selection.
    const from = marked.indexOf('|');
    const text = marked.replace('|', '');
    const result = leaveList(text, from);
    return result && result.text.slice(0, result.caret) + '|' + result.text.slice(result.caret);
  }

  it('Enter on the empty last item of a numbered list leaves a blank line between the list and the caret', () => {
    expect(left('1. a\n2. b\n3. |')).toBe('1. a\n2. b\n\n|');
  });

  it('Bulleted and task lists are left the same way', () => {
    expect(left('- a\n- |')).toBe('- a\n\n|');
    expect(left('- a\n- [ ] |')).toBe('- a\n\n|');
    expect(left('- a\n- [x] |')).toBe('- a\n\n|');
    expect(left('- a\n- [X] |')).toBe('- a\n\n|');
  });

  it('A loose list keeps a single blank line before the caret', () => {
    expect(left('1. a\n\n2. |')).toBe('1. a\n\n|');
  });

  it('An empty item in the middle puts the caret on its own line between the two halves, and the numbers below count on', () => {
    expect(left('1. a\n2. |\n3. c')).toBe('1. a\n\n|\n\n2. c');
    expect(left('1. a\n\n2. |\n\n3. c')).toBe('1. a\n\n|\n\n2. c');
  });

  it('An empty first item needs no blank line above it', () => {
    expect(left('1. |\n2. b')).toBe('|\n\n1. b');
    expect(left('- |')).toBe('|');
  });

  it("Numbers losing a digit keep the items' text lines attached", () => {
    expect(left('8. a\n9. |\n10. c\n    cont')).toBe('8. a\n\n|\n\n9. c\n   cont');
  });

  it('Trailing spaces, or a caret right after the marker, still count as an empty item', () => {
    expect(left('- a\n-   |  ')).toBe('- a\n\n|');
    expect(left('- a\n- |   ')).toBe('- a\n\n|');
  });

  it('The caret line is separated from any text next to it, not only from items of the same list', () => {
    expect(left('- a\n* |')).toBe('- a\n\n|');
    expect(left('1. a\n2) |')).toBe('1. a\n\n|');
    expect(left('> q\n- [ ] |')).toBe('> q\n\n|');
    expect(left('- a\n- |\n---')).toBe('- a\n\n|\n\n---');
    expect(left('2) |\n10. k')).toBe('|\n\n10. k');
  });

  it('An empty item followed by an unindented line leaves that line as its own paragraph', () => {
    expect(left('- a\n- |\nfoo')).toBe('- a\n\n|\n\nfoo');
  });

  it('Nested and non-empty items, a caret inside the marker, and non-list lines are left to the normal Enter', () => {
    expect(left('1. a\n   1. |')).toBeNull();
    expect(left('- a|')).toBeNull();
    expect(left('- a\n- b|')).toBeNull();
    expect(left('1. a\n10|. ')).toBeNull();
    expect(left('1. a\n2|. ')).toBeNull();
    expect(left('> - a\n> - b|')).toBeNull();
    expect(left('> 1. a\n>    1. |')).toBeNull();
    expect(left('plain|')).toBeNull();
    expect(left('```\n- |\n```')).toBeNull();
    expect(left('- a\n- |\n  more')).toBeNull();
  });
});

describe('Lists inside quotes', () => {
  /** `marked` with every line in a quote: `prefix` before each line's text, and the bare marker on blank lines. */
  const quoted = (marked: string, prefix = '> ') =>
    marked
      .split('\n')
      .map((row) => (row === '' ? prefix.trimEnd() : prefix + row))
      .join('\n');

  /** Runs `check` on `marked` bare and in one and two levels of quote: the result must be the bare one with the prefix. */
  function sameInQuotes(marked: string, check: (m: string) => string | null) {
    const bare = check(marked);
    expect(bare).not.toBeNull();
    for (const prefix of ['> ', '> > ']) {
      expect(check(quoted(marked, prefix))).toBe(quoted(bare!, prefix));
    }
  }

  /** Runs `leaveList` on `marked` (caret `|`); returns the result with the caret marked again, or null. */
  function left(marked: string): string | null {
    const from = marked.indexOf('|');
    const text = marked.replace('|', '');
    const result = leaveList(text, from);
    return result && result.text.slice(0, result.caret) + '|' + result.text.slice(result.caret);
  }

  it('Tab nests a quoted list item under the item above, after the quote marker', () => {
    expect(indent('> 1. a\n> 2. b|')).toBe('> 1. a\n>    1. b');
    expect(indent('> - a\n> - b|')).toBe('> - a\n>   - b');
    expect(indent('> 1. a\n> 2. b|\n> 3. c')).toBe('> 1. a\n>    1. b\n> 2. c');
    expect(indent('>1. a\n>2. b|')).toBe('>1. a\n>    1. b');
  });

  it('Shift+Tab moves a nested quoted item back out and numbers it after its parent', () => {
    expect(outdent('> 1. a\n>    1. b|')).toBe('> 1. a\n> 2. b');
    expect(outdent('> - a\n>   - b|')).toBe('> - a\n> - b');
    expect(outdent('> 1. a\n>    1. b|\n>    2. c')).toBe('> 1. a\n> 2. b\n>    1. c');
  });

  it('Children and continuation lines of a quoted item keep their quote marker when it moves', () => {
    const text = lines(
      '> 1. a',
      '> 2. b|',
      '>    continued',
      '>    - child',
      '>    ```',
      '>    code',
      '>    ```',
      '> 3. c',
    );
    const nested = lines(
      '> 1. a',
      '>    1. b',
      '>       continued',
      '>       - child',
      '>       ```',
      '>       code',
      '>       ```',
      '> 2. c',
    );
    expect(indent(text)).toBe(nested);
    expect(outdent(nested.replace('1. b', '1. b|'))).toBe(
      lines(
        '> 1. a',
        '> 2. b',
        '>    continued',
        '>    - child',
        '>    ```',
        '>    code',
        '>    ```',
        '> 3. c',
      ),
    );
  });

  it('Lists inside a quote inside a quote work the same', () => {
    expect(indent('> > 1. a\n> > 2. b|')).toBe('> > 1. a\n> >    1. b');
    expect(outdent('> > 1. a\n> >    1. b|')).toBe('> > 1. a\n> > 2. b');
    expect(bullet('[> > a\n> > b]')).toBe('> > - a\n> > - b');
    expect(left('> > 1. a\n> > 2. |')).toBe('> > 1. a\n> >\n> > |');
    sameInQuotes('1. a\n2. b|\n   continued\n   - c\n3. d', (m) => indent(m));
    sameInQuotes('1. a\n   1. b|\n      continued\n   2. c', (m) => outdent(m));
  });

  it('The bullet button turns quoted lines into a quoted list', () => {
    expect(bullet('[> a\n> b]')).toBe('> - a\n> - b');
    expect(numbered('[> a\n> b]')).toBe('> 1. a\n> 2. b');
    expect(bullet('> a|')).toBe('> - a');
    expect(bullet('[> a\n>\n> b]')).toBe('> - a\n>\n> - b');
    expect(bullet('[> 1. a\n> b]')).toBe('> - a\n> - b');
    expect(bullet('>|')).toBe('> - ');
    expect(bullet('x\n[> a\n> b]\ny')).toBe('x\n> - a\n> - b\ny');
  });

  it("Removing a quoted item's marker lines it up under the item above, inside the quote", () => {
    expect(bullet('[> - a\n> - b]')).toBe('> a\n> b');
    expect(numbered('> 1. a\n> 2. |b\n> 3. c')).toBe('> 1. a\n>    b\n> 2. c');
    expect(bullet('> 1. a\n>    - |b')).toBe('> 1. a\n>    b');
    expect(numbered('> 1. a\n>    1. |b')).toBe('> 1. a\n>    b');
    expect(bullet('> - a\n> - |')).toBe('> - a\n>');
    sameInQuotes('- a\n  - x\n[- b\n- c]', (m) => toggled(toggleBulletList, m));
  });

  it('A removed quoted item does not line up under an item outside its quote', () => {
    expect(bullet('- a\n> - |b')).toBe('- a\n> b');
    expect(bullet('> - a\n\n- |b')).toBe('> - a\n\nb');
  });

  it('Numbering a quoted nested list restarts each level at 1', () => {
    expect(numbered('[> - a\n>   - b\n>   - c\n> - d]')).toBe(
      '> 1. a\n>    1. b\n>    2. c\n> 2. d',
    );
    sameInQuotes('[foo\n   bar\n   baz\nqux]', (m) => toggled(toggleOrderedList, m));
    sameInQuotes('[a\n   b\n      c\n   d\ne]', (m) => toggled(toggleOrderedList, m));
  });

  it('Enter on an empty quoted item leaves the list with an empty quote line, staying in the quote', () => {
    expect(left('> 1. a\n> 2. |')).toBe('> 1. a\n>\n> |');
    expect(left('> - a\n> - |')).toBe('> - a\n>\n> |');
    expect(left('> - a\n> - [ ] |')).toBe('> - a\n>\n> |');
    expect(left('> 1. a\n> 2. |\n> 3. c')).toBe('> 1. a\n>\n> |\n>\n> 2. c');
    expect(left('> 1. |\n> 2. b')).toBe('> |\n>\n> 1. b');
    expect(left('> - |')).toBe('> |');
    expect(left('> 1. a\n>\n> 2. |')).toBe('> 1. a\n>\n> |');
    expect(left('> - a\n> - |\nfoo')).toBe('> - a\n>\n> |\n>\nfoo');
    expect(left('> > - a\n> > - |\n> b')).toBe('> > - a\n> >\n> > |\n> >\n> b');
  });

  it('A list item whose content is a quote is left to the normal keys', () => {
    expect(bullet('- > a|')).toBe('> a');
    expect(numbered('- > a|')).toBe('1. > a');
    expect(numbered('[- > a\n  > b]')).toBe('1. > a\n   > b');
    expect(bullet('> - a\n>   > q|')).toBe('> - a\n>   > q');
    expect(left('- > |')).toBeNull();
    expect(left('- a\n- > |')).toBeNull();
    expect(indent('- a\n- > b|')).toBe('- a\n  - > b');
  });

  it('Quoted lines a quote absorbs without their own marker are left unchanged', () => {
    expect(indent('> 1. a\n> 2. b|\nlazy')).toBe('> 1. a\n>    1. b\nlazy');
    expect(outdent('> 1. a\n>    1. b|\nlazy')).toBe('> 1. a\n> 2. b\nlazy');
    expect(bullet('[> a\nb]')).toBe('> - a\nb');
    expect(numbered('[> - a\n> - b\nlazy]')).toBe('> 1. a\n> 2. b\nlazy');
    expect(bullet('[> - a\n> - b\nlazy]')).toBe('> a\n> b\nlazy');
  });
});

describe('Lists inside quotes: quotes in items, underlines and prefix styles', () => {
  it('A quote inside a quoted item moves with the item', () => {
    expect(indent('> 1. a\n> 2. b|\n>    > q\n>    > r')).toBe(
      '> 1. a\n>    1. b\n>       > q\n>       > r',
    );
    expect(outdent('> 1. a\n>    1. b|\n>       > q\n>       > r')).toBe(
      '> 1. a\n> 2. b\n>    > q\n>    > r',
    );
    expect(indent('> - x\n> - > a|\n>   > b')).toBe('> - x\n>   - > a\n>     > b');
    const nine = Array.from({ length: 9 }, (_, i) => `> ${i + 1}. x`).join('\n');
    expect(numbered(`${nine}\n> - |a\n>   > q\n>   > r`)).toBe(
      `${nine}\n> 10. a\n>     > q\n>     > r`,
    );
  });

  it('A setext underline in a quoted item moves with its text', () => {
    expect(indent('> 1. a\n> 2. b|\n>    text\n>    ---')).toBe(
      '> 1. a\n>    1. b\n>       text\n>       ---',
    );
    expect(outdent('> 1. a\n>    1. b|\n>       text\n>       ===')).toBe(
      '> 1. a\n> 2. b\n>    text\n>    ===',
    );
    expect(numbered('> - |a\n>   text\n>   ---')).toBe('> 1. a\n>    text\n>    ---');
  });

  it('A quote marker with no space after it, or indented on one line, still nests', () => {
    expect(indent('>1. a\n>2. b|')).toBe('>1. a\n>    1. b');
    expect(outdent('>1. a\n>    1. b|')).toBe('>1. a\n> 2. b');
    expect(indent('> 1. a\n  > 2. b|')).toBe('> 1. a\n  >    1. b');
    expect(bullet('[>a\n>b]')).toBe('> - a\n> - b');
  });

  it('A bare marker under plain text is left alone by the buttons, and one under a list item is replaced, quoted or not', () => {
    expect(bullet('foo\n[- ]')).toBe('foo\n- ');
    expect(bullet('> foo\n> [- ]')).toBe('> foo\n> - ');
    expect(bullet('foo\n[1. ]')).toBe('foo\n1. ');
    expect(bullet('[foo\n- ]')).toBe('- foo\n- ');
    expect(numbered('> foo\n> [- ]')).toBe('> foo\n> - ');
    expect(numbered('[foo\n- ]')).toBe('1. foo\n2. ');
    expect(bullet('[foo\n1. ]')).toBe('- foo\n- ');
    expect(numbered('1. a\n- |')).toBe('1. a\n2. ');
    expect(numbered('[> foo\n> - ]')).toBe('> 1. foo\n> 2. ');
  });
});
