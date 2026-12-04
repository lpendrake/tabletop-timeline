import { describe, it, expect } from 'vitest';
import { indentListItems, outdentListItems } from '../list-indent';

type Shift = typeof indentListItems;

/** Runs `shift` on `marked`, where `|` is a caret and `[`…`]` a selected range; returns the new text. */
function run(shift: Shift, marked: string): string | null {
  const caret = marked.indexOf('|');
  const open = marked.indexOf('[');
  const close = marked.indexOf(']');
  const text = marked.replace(/[|[\]]/g, '');
  const range = caret >= 0 ? { from: caret, to: caret } : { from: open, to: close - 1 };
  return shift(text, [range]);
}

const indent = (marked: string) => run(indentListItems, marked);
const outdent = (marked: string) => run(outdentListItems, marked);
const lines = (...rows: string[]) => rows.join('\n');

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

  it('Non-list lines, code inside a list and quoted lists are left to normal indentation', () => {
    expect(indent('hello|')).toBeNull();
    expect(indent('1. a\n   continued|')).toBeNull();
    expect(indent('- a\n  ```\n  - b|\n  ```')).toBeNull();
    expect(indent('> - a\n> - b|')).toBeNull();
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
