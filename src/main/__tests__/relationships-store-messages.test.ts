import { afterEach, describe, expect, it } from 'vitest';
import { setConflictMessage } from '../../shared/relationships/index.js';
import { installPseudoLocale } from '../../shared/i18n/__tests__/pseudo-locale.js';
import { RelationshipsStore } from '../relationships-store.js';

const A = 'a1b2';
const C = 'c3d4';

function repSet(value: number): string {
  return `{{rp01.set Rep set: {holder:[[${A}]]}'s rep with {observer:[[${C}]]} is {value:${value}} — {reason:x}}}`;
}

let restore: (() => Promise<void>) | null = null;
afterEach(async () => {
  await restore?.();
  restore = null;
});

describe('relationships store messages', () => {
  it("Main and the renderer show the same 'only one note may set this' message", async () => {
    restore = await installPseudoLocale();
    const store = new RelationshipsStore();
    store.seedKnownNotes([
      { path: 'notes/a.md', id: A },
      { path: 'notes/c.md', id: C },
    ]);
    store.rebuild([
      { path: 'notes/n1.md', source: repSet(5), title: 'Note', isEvent: false },
      { path: 'notes/n2.md', source: repSet(9), title: 'Note', isEvent: false },
    ]);

    const first = store.invalid().find((entry) => entry.path === 'notes/n1.md');
    const expected = setConflictMessage(
      { duplicateInBuffer: false, externalPaths: ['notes/n2.md'] },
      () => undefined,
    );
    expect(first?.messages).toEqual([expected]);
    expect(expected).toContain('⟦Only one note may set this relationship⟧');
  });
});
